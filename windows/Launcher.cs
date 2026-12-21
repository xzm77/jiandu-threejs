using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
#if SERVER
using System.Runtime.InteropServices;
#else
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Windows.Forms;
#endif

internal static class Launcher
{
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;

    private static string DataFile(string name)
    {
        string file = Path.Combine(Root, "游戏数据", name);
        if (!File.Exists(file))
            throw new FileNotFoundException("找不到“游戏数据\\" + name + "”，请完整解压游戏包后再运行。");
        return file;
    }

#if SERVER
    // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION 中只设置 BasicLimitInformation.LimitFlags。
    [StructLayout(LayoutKind.Explicit, Size = 144)]
    private struct JobLimits
    {
        [FieldOffset(16)] public uint LimitFlags;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    private static void BindServerLifetime()
    {
        const int JobObjectExtendedLimitInformation = 9;
        const uint KillOnJobClose = 0x2000;
        var limits = new JobLimits { LimitFlags = KillOnJobClose };
        // 先让启动器加入作业，Node 从创建起就归它管理。唯一的不可继承句柄由系统在启动器退出时关闭。
        using (var self = Process.GetCurrentProcess())
        {
            IntPtr job = CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero ||
                !SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref limits, Marshal.SizeOf(limits)) ||
                !AssignProcessToJobObject(job, self.Handle))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
    }

    private static int Main(string[] args)
    {
        string mode = args.Length == 0 ? "--lan" : args[0];
        if (args.Length > 1 || (mode != "--lan" && mode != "--local" && mode != "--check"))
        {
            Console.Error.WriteLine("用法：启动联机服务器.exe [--lan | --local | --check]");
            return 2;
        }

        int code = 1;
        try
        {
            string node = DataFile("node.exe");
            string server = DataFile("server.cjs");
            if (mode == "--check") return 0;

            var start = new ProcessStartInfo
            {
                FileName = node,
                WorkingDirectory = Root,
                Arguments = "--disable-warning=ExperimentalWarning \"" + server + "\" " + mode,
                UseShellExecute = false,
                CreateNoWindow = false
            };
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables.Remove("NODE_PATH");
            BindServerLifetime();
            Console.WriteLine("正在启动{0}服务器，关闭此窗口即可停止。", mode == "--local" ? "本机测试" : "局域网");
            using (Process child = Process.Start(start))
            {
                child.WaitForExit();
                code = child.ExitCode;
            }
            if (code == 0) return 0;
            Console.Error.WriteLine("服务器异常退出（代码 {0}），请查看上方提示。", code);
        }
        catch (Exception error)
        {
            Console.Error.WriteLine("无法启动联机服务器：" + error.Message);
        }
        if (args.Length == 0 && !Console.IsInputRedirected)
        {
            Console.Write("按回车键关闭窗口…");
            Console.ReadLine();
        }
        return code;
    }
#else
    private const string Home = "http://127.0.0.1:9033/";

    private static bool LocalServerReady(string trialPath)
    {
        const string marker = "JianDuYunGuan-LAN-1";
        try
        {
            using (var client = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }))
            {
                // 旧试玩服务会缓存启动时的战斗脚本，协议相同并不意味着玩法相同。
                byte[] rules = File.ReadAllBytes(trialPath);
                client.Timeout = TimeSpan.FromMilliseconds(500);
                client.MaxResponseContentBufferSize = Math.Max(marker.Length, rules.Length);
                using (var response = client.GetAsync(Home + "api/status").GetAwaiter().GetResult())
                {
                    if (response.StatusCode != HttpStatusCode.OK) return false;
                    byte[] body = response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
                    if (Encoding.ASCII.GetString(body) != marker) return false;
                }
                return rules.SequenceEqual(client.GetByteArrayAsync(Home + "trial.js").GetAwaiter().GetResult());
            }
        }
        catch (HttpRequestException) { return false; }
        catch (OperationCanceledException) { return false; }
    }

    private static void OpenGame(Uri target)
    {
        var folders = new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 };
        var browsers = new[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" };
        foreach (string browser in browsers)
        {
            foreach (var folder in folders)
            {
                string root = Environment.GetFolderPath(folder);
                if (root.Length == 0) continue;
                string exe = Path.Combine(root, browser);
                if (!File.Exists(exe)) continue;
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = exe,
                        WorkingDirectory = Path.GetDirectoryName(exe),
                        Arguments = "--app=\"" + target.AbsoluteUri + "\"",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    });
                    return;
                }
                catch (Win32Exception) { continue; }
            }
        }
        Process.Start(new ProcessStartInfo
        {
            FileName = target.IsFile ? target.LocalPath : target.AbsoluteUri,
            UseShellExecute = true
        });
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool check = args.Length == 1 && args[0] == "--check";
        if (args.Length != 0 && !check) return 2;
        try
        {
            string index = DataFile("index.html");
            string trial = DataFile("trial.js");
            if (!check) OpenGame(new Uri(LocalServerReady(trial) ? Home : index));
            return 0;
        }
        catch (Exception error)
        {
            if (!check) MessageBox.Show("无法打开游戏：" + error.Message, "剑渡云关",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
#endif
}
