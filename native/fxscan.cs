using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

static class FxScan
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 4)]
    struct FD
    {
        public uint attr;
        public long ctime;
        public long atime;
        public long mtime;
        public uint sizeHigh;
        public uint sizeLow;
        public uint reserved0;
        public uint reserved1;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string alt;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr FindFirstFileExW(string name, int infoLevel, out FD data, int searchOp, IntPtr filter, int flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool FindNextFileW(IntPtr h, out FD data);
    [DllImport("kernel32.dll")]
    static extern bool FindClose(IntPtr h);

    static readonly IntPtr invalidHandle = new IntPtr(-1);
    const uint attrDir = 0x10, attrReparse = 0x400, attrOffline = 0x1000, attrRecallOpen = 0x40000, attrRecallAccess = 0x400000;
    const uint tagMount = 0xA0000003, tagSymlink = 0xA000000C;
    const long bigFile = 32L * 1024 * 1024;

    delegate void EntryFn(ref FD d, bool isDir);

    static string LP(string p)
    {
        if (p.StartsWith(@"\\?\")) return p;
        if (p.StartsWith(@"\\")) return @"\\?\UNC\" + p.Substring(2);
        p = p.Replace('/', '\\');
        while (p.Contains(@"\\")) p = p.Replace(@"\\", @"\");
        return @"\\?\" + p;
    }

    static string Join(string dir, string name) { return dir.EndsWith("\\") ? dir + name : dir + "\\" + name; }

    static long Ms(long ft) { return ft <= 0 ? 0 : (ft - 116444736000000000L) / 10000; }

    static long SizeOf(ref FD d)
    {
        if ((d.attr & (attrOffline | attrRecallAccess | attrRecallOpen)) != 0) return 0;
        return ((long)d.sizeHigh << 32) | d.sizeLow;
    }

    static bool IsLink(ref FD d)
    {
        return (d.attr & attrReparse) != 0 && (d.reserved0 == tagMount || d.reserved0 == tagSymlink);
    }

    static bool Enum(string dir, EntryFn fn)
    {
        FD d;
        string pat = LP(dir.TrimEnd('\\')) + "\\*";
        IntPtr h = FindFirstFileExW(pat, 1, out d, 0, IntPtr.Zero, 2);
        if (h == invalidHandle) { lastErr = Marshal.GetLastWin32Error(); return false; }
        try
        {
            do
            {
                string n = d.name;
                if (n == "." || n == "..") continue;
                if (IsLink(ref d)) continue;
                fn(ref d, (d.attr & attrDir) != 0);
            } while (FindNextFileW(h, out d));
        }
        finally { FindClose(h); }
        return true;
    }

    static string ExtOf(string name)
    {
        int i = name.LastIndexOf('.');
        if (i <= 0 || name.Length - i - 1 > 8) return "";
        return name.Substring(i + 1).ToLowerInvariant();
    }

    [ThreadStatic] static int lastErr;
    static readonly List<string> problems = new List<string>();

    static StreamWriter Out;
    static readonly object OutLock = new object();
    static void Line(string s) { lock (OutLock) { Out.Write(s); Out.Write('\n'); } }

    class Node
    {
        public int id, parent;
        public string name, path;
        public long size, own, files;
    }

    static readonly List<Node> Nodes = new List<Node>();
    static readonly Queue<Node> Work = new Queue<Node>();
    static int Pending;
    static volatile bool Cancel;
    static volatile bool Done;
    static long TFiles, TDirs, TBytes, Errors;
    static volatile string Current = "";
    static readonly List<string> Bigs = new List<string>();

    static void Worker(object o)
    {
        var ext = (Dictionary<string, long[]>)o;
        while (true)
        {
            Node n;
            lock (Work)
            {
                while (Work.Count == 0)
                {
                    if (Pending == 0) { Monitor.PulseAll(Work); return; }
                    Monitor.Wait(Work);
                }
                n = Work.Dequeue();
            }
            try { Process(n, ext); } catch { Interlocked.Increment(ref Errors); }
            lock (Work) { Pending--; if (Pending == 0) Monitor.PulseAll(Work); }
        }
    }

    static void Process(Node n, Dictionary<string, long[]> ext)
    {
        if (Cancel) return;
        Current = n.path;
        var subs = new List<Node>();
        bool ok = Enum(n.path, delegate (ref FD d, bool isDir)
        {
            if (isDir)
            {
                var c = new Node();
                c.parent = n.id; c.name = d.name; c.path = Join(n.path, d.name);
                subs.Add(c);
                return;
            }
            long sz = SizeOf(ref d);
            n.files++;
            n.size += sz;
            Interlocked.Increment(ref TFiles);
            Interlocked.Add(ref TBytes, sz);
            string e = ExtOf(d.name);
            long[] v;
            if (!ext.TryGetValue(e, out v)) { v = new long[2]; ext[e] = v; }
            v[0] += sz; v[1]++;
            if (sz >= bigFile)
            {
                string line = "B\t" + n.id + "\t" + sz + "\t" + Ms(d.mtime) + "\t" + Ms(d.atime) + "\t" + d.name;
                lock (Bigs) Bigs.Add(line);
            }
            else n.own += sz;
        });
        if (!ok)
        {
            Interlocked.Increment(ref Errors);
            int code = lastErr;
            if (code != 2 && code != 3 && code != 18) lock (problems) if (problems.Count < 2000) problems.Add("Q\t" + code + "\t" + n.path);
        }
        if (subs.Count == 0) return;
        lock (Nodes) { foreach (var c in subs) { c.id = Nodes.Count; Nodes.Add(c); } }
        Interlocked.Add(ref TDirs, subs.Count);
        lock (Work)
        {
            foreach (var c in subs) Work.Enqueue(c);
            Pending += subs.Count;
            Monitor.PulseAll(Work);
        }
    }

    static int Tree(string root)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var rootNode = new Node();
        rootNode.id = 0; rootNode.parent = -1; rootNode.name = root; rootNode.path = root;
        Nodes.Add(rootNode);
        TDirs = 1;

        var stdin = new Thread(delegate ()
        {
            try
            {
                var r = new StreamReader(Console.OpenStandardInput());
                string l;
                while ((l = r.ReadLine()) != null) if (l.Trim() == "cancel") break;
                Cancel = true;
            }
            catch { }
        });
        stdin.IsBackground = true;
        stdin.Start();

        var prog = new Thread(delegate ()
        {
            while (!Done)
            {
                Line("P\t" + Interlocked.Read(ref TFiles) + "\t" + Interlocked.Read(ref TDirs) + "\t" + Interlocked.Read(ref TBytes) + "\t" + Current);
                lock (OutLock) Out.Flush();
                Thread.Sleep(200);
            }
        });
        prog.IsBackground = true;
        prog.Start();

        Work.Enqueue(rootNode);
        Pending = 1;
        int n = Math.Max(2, Math.Min(6, Environment.ProcessorCount / 2));
        var threads = new List<Thread>();
        var exts = new List<Dictionary<string, long[]>>();
        for (int i = 0; i < n; i++)
        {
            var ext = new Dictionary<string, long[]>();
            exts.Add(ext);
            var t = new Thread(Worker, 4 * 1024 * 1024);
            t.IsBackground = true;
            t.Start(ext);
            threads.Add(t);
        }
        foreach (var t in threads) t.Join();
        Done = true;
        prog.Join();

        for (int i = Nodes.Count - 1; i > 0; i--)
        {
            var c = Nodes[i];
            var p = Nodes[c.parent];
            p.size += c.size;
            p.files += c.files;
        }

        var sb = new StringBuilder(1 << 20);
        foreach (var d in Nodes)
        {
            sb.Append("D\t").Append(d.id).Append('\t').Append(d.parent).Append('\t').Append(d.size).Append('\t')
              .Append(d.files).Append('\t').Append(d.own).Append('\t').Append(d.name).Append('\n');
            if (sb.Length > (1 << 20)) { lock (OutLock) Out.Write(sb.ToString()); sb.Clear(); }
        }
        lock (OutLock) Out.Write(sb.ToString());
        foreach (var b in Bigs) Line(b);
        foreach (var q in problems) Line(q);

        var merged = new Dictionary<string, long[]>();
        foreach (var ext in exts)
            foreach (var kv in ext)
            {
                long[] v;
                if (!merged.TryGetValue(kv.Key, out v)) { v = new long[2]; merged[kv.Key] = v; }
                v[0] += kv.Value[0]; v[1] += kv.Value[1];
            }
        foreach (var kv in merged) Line("E\t" + kv.Key + "\t" + kv.Value[0] + "\t" + kv.Value[1]);
        Line("X\t" + rootNode.size + "\t" + TFiles + "\t" + Nodes.Count + "\t" + Errors + "\t" + sw.ElapsedMilliseconds + "\t" + (Cancel ? 1 : 0));
        lock (OutLock) Out.Flush();
        return 0;
    }

    static int Workers { get { return Math.Max(2, Math.Min(4, Environment.ProcessorCount / 2)); } }

    static string SizeLine(string id, string p)
    {
        long size = 0, files = 0, newest = 0;
        bool exists = false, isFile = false;
        FD self;
        IntPtr h = FindFirstFileExW(LP(p.TrimEnd('\\')), 1, out self, 0, IntPtr.Zero, 0);
        if (h != invalidHandle)
        {
            FindClose(h);
            exists = true;
            newest = Ms(self.mtime);
            if (IsLink(ref self)) return "S\t" + id + "\t0\t0\t" + newest + "\t1\t0";
            if ((self.attr & attrDir) == 0) { isFile = true; size = SizeOf(ref self); files = 1; }
        }
        else if (Directory.Exists(p)) exists = true;

        if (exists && !isFile)
        {
            var stack = new Stack<string>();
            stack.Push(p);
            while (stack.Count > 0)
            {
                string dir = stack.Pop();
                Enum(dir, delegate (ref FD d, bool isDir)
                {
                    if (isDir) { stack.Push(Join(dir, d.name)); return; }
                    size += SizeOf(ref d);
                    files++;
                    long m = Ms(d.mtime);
                    if (m > newest) newest = m;
                });
            }
        }
        return "S\t" + id + "\t" + size + "\t" + files + "\t" + newest + "\t" + (exists ? 1 : 0) + "\t" + (isFile ? 1 : 0);
    }

    static int Sizes()
    {
        var paths = new List<string>();
        var r = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        string l;
        while ((l = r.ReadLine()) != null) { l = l.Trim(); if (l.Length > 0) paths.Add(l); }
        var res = new string[paths.Count];
        Parallel.For(0, paths.Count, new ParallelOptions { MaxDegreeOfParallelism = Workers }, delegate (int i)
        {
            res[i] = SizeLine(i.ToString(), paths[i]);
        });
        foreach (var s in res) Line(s);
        Out.Flush();
        return 0;
    }

    static int Serve()
    {
        var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        int workers = Workers;
        var sem = new SemaphoreSlim(workers);
        string l;
        while ((l = reader.ReadLine()) != null)
        {
            var f = l.Split('\t');
            if (f[0] == "size" && f.Length >= 3)
            {
                string id = f[1], p = f[2];
                sem.Wait();
                ThreadPool.QueueUserWorkItem(delegate
                {
                    string line;
                    try { line = SizeLine(id, p); } catch { line = "S\t" + id + "\t0\t0\t0\t0\t0"; }
                    lock (OutLock) { Out.Write(line); Out.Write('\n'); Out.Flush(); }
                    sem.Release();
                });
            }
            else if (f[0] == "cmd" && f.Length >= 2)
            {
                string id = f[1];
                ThreadPool.QueueUserWorkItem(delegate { CmdLines(id); });
            }
            else if (f[0] == "mem" && f.Length >= 2)
            {
                string id = f[1];
                ThreadPool.QueueUserWorkItem(delegate { Reply(MemStatus(id)); });
            }
            else if (f[0] == "boost" && f.Length >= 3)
            {
                string id = f[1], flags = f[2], excl = f.Length >= 4 ? f[3] : "";
                ThreadPool.QueueUserWorkItem(delegate { Reply(Boost(id, flags, excl, -1)); });
            }
            else if (f[0] == "locks" && f.Length >= 3)
            {
                string id = f[1], p = f[2];
                ThreadPool.QueueUserWorkItem(delegate { Reply("L\t" + id + "\t" + string.Join("|", Lockers(p))); });
            }
            else if (f[0] == "spi" && f.Length >= 4)
            {
                string id = f[1], what = f[2];
                var nums = new List<int>();
                for (int i = 3; i < f.Length; i++) { int v; if (int.TryParse(f[i], out v)) nums.Add(v); }
                Reply("V\t" + id + "\t" + (ApplySpi(what, nums.ToArray()) ? 1 : 0));
            }
            else if (f[0] == "trim" && f.Length >= 3)
            {
                string id = f[1];
                int pid;
                int.TryParse(f[2], out pid);
                ThreadPool.QueueUserWorkItem(delegate { Reply(Boost(id, "t", "", pid)); });
            }
        }
        for (int i = 0; i < workers; i++) sem.Wait();
        return 0;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct RmUniqueProcess { public int processId; public int startLow; public int startHigh; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct RmProcessInfo
    {
        public RmUniqueProcess process;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string appName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string serviceName;
        public int appType;
        public uint appStatus;
        public uint sessionId;
        [MarshalAs(UnmanagedType.Bool)] public bool restartable;
    }

    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
    static extern int RmStartSession(out uint handle, int flags, StringBuilder key);
    [DllImport("rstrtmgr.dll")]
    static extern int RmEndSession(uint handle);
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
    static extern int RmRegisterResources(uint handle, uint nFiles, string[] files, uint nApps, IntPtr apps, uint nServices, string[] services);
    [DllImport("rstrtmgr.dll")]
    static extern int RmGetList(uint handle, out uint needed, ref uint count, [In, Out] RmProcessInfo[] info, ref uint reasons);

    static List<string> Lockers(string path)
    {
        var names = new List<string>();
        var files = new List<string>();
        try
        {
            if (File.Exists(path)) files.Add(path);
            else if (Directory.Exists(path))
            {
                var stack = new Stack<string>();
                stack.Push(path);
                while (stack.Count > 0 && files.Count < 200)
                {
                    string dir = stack.Pop();
                    Enum(dir, delegate (ref FD d, bool isDir)
                    {
                        if (isDir) stack.Push(Join(dir, d.name));
                        else if (files.Count < 200) files.Add(Join(dir, d.name));
                    });
                }
            }
        }
        catch { }
        if (files.Count == 0) return names;
        uint handle;
        var key = new StringBuilder(64);
        if (RmStartSession(out handle, 0, key) != 0) return names;
        try
        {
            if (RmRegisterResources(handle, (uint)files.Count, files.ToArray(), 0, IntPtr.Zero, 0, null) != 0) return names;
            uint needed, count = 0, reasons = 0;
            int r = RmGetList(handle, out needed, ref count, null, ref reasons);
            if (r == 234 && needed > 0)
            {
                var info = new RmProcessInfo[needed];
                count = needed;
                if (RmGetList(handle, out needed, ref count, info, ref reasons) == 0)
                    for (int i = 0; i < count; i++) { var n = Clean(info[i].appName); if (n.Length > 0 && !names.Contains(n)) names.Add(n); }
            }
        }
        finally { RmEndSession(handle); }
        return names;
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool SystemParametersInfo(uint action, uint param, IntPtr pv, uint winIni);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool SystemParametersInfo(uint action, uint param, int[] pv, uint winIni);

    static bool ApplySpi(string what, int[] v)
    {
        const uint persist = 3;
        if (what == "kbd" && v.Length >= 2)
            return SystemParametersInfo(0x0017, (uint)v[0], IntPtr.Zero, persist) & SystemParametersInfo(0x000B, (uint)v[1], IntPtr.Zero, persist);
        if (what == "mouse" && v.Length >= 3)
            return SystemParametersInfo(0x0004, 0, new[] { v[0], v[1], v[2] }, persist);
        return false;
    }

    static void Reply(string line) { lock (OutLock) { Out.Write(line); Out.Write('\n'); Out.Flush(); } }

    [StructLayout(LayoutKind.Sequential)]
    struct PERFINFO
    {
        public int cb;
        public IntPtr CommitTotal, CommitLimit, CommitPeak, PhysicalTotal, PhysicalAvailable, SystemCache, KernelTotal, KernelPaged, KernelNonpaged, PageSize;
        public int HandleCount, ProcessCount, ThreadCount;
    }
    [DllImport("kernel32.dll", EntryPoint = "K32GetPerformanceInfo")]
    static extern bool GetPerformanceInfo(out PERFINFO p, int size);
    [DllImport("kernel32.dll", EntryPoint = "K32EmptyWorkingSet")]
    static extern bool EmptyWorkingSet(IntPtr h);
    [DllImport("ntdll.dll")]
    static extern int NtSetSystemInformation(int cls, ref int info, int len);
    [DllImport("ntdll.dll")]
    static extern int NtQuerySystemInformation(int cls, IntPtr buf, int len, out int ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetSystemFileCacheSize(IntPtr min, IntPtr max, int flags);
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool OpenProcessToken(IntPtr h, uint access, out IntPtr tok);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool LookupPrivilegeValueW(string sys, string name, out long luid);
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct TOKPRIV { public int count; public long luid; public int attr; }
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool AdjustTokenPrivileges(IntPtr tok, bool disableAll, ref TOKPRIV state, int len, IntPtr prev, IntPtr retLen);

    const int SystemMemoryListInformation = 80;
    const int MemoryFlushModifiedList = 3, MemoryPurgeStandbyList = 4;

    static bool EnablePriv(string name)
    {
        IntPtr tok;
        if (!OpenProcessToken(GetCurrentProcess(), 0x20 | 0x8, out tok)) return false;
        try
        {
            long luid;
            if (!LookupPrivilegeValueW(null, name, out luid)) return false;
            var tp = new TOKPRIV { count = 1, luid = luid, attr = 2 };
            return AdjustTokenPrivileges(tok, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero) && Marshal.GetLastWin32Error() == 0;
        }
        finally { CloseHandle(tok); }
    }

    static bool MemLists(long pageSize, out long standby, out long modified, out long free)
    {
        standby = modified = free = 0;
        if (!EnablePriv("SeProfileSingleProcessPrivilege")) return false;
        int n = 5 + 8 + 8 + 1, size = IntPtr.Size * n, ret;
        IntPtr buf = Marshal.AllocHGlobal(size);
        try
        {
            if (NtQuerySystemInformation(SystemMemoryListInformation, buf, size, out ret) != 0) return false;
            Func<int, long> at = delegate (int i) { return Marshal.ReadIntPtr(buf, i * IntPtr.Size).ToInt64(); };
            free = (at(0) + at(1)) * pageSize;
            modified = (at(2) + at(3)) * pageSize;
            for (int i = 0; i < 8; i++) standby += at(5 + i) * pageSize;
            return true;
        }
        finally { Marshal.FreeHGlobal(buf); }
    }

    static string MemStatus(string id)
    {
        PERFINFO pi;
        GetPerformanceInfo(out pi, Marshal.SizeOf(typeof(PERFINFO)));
        long ps = pi.PageSize.ToInt64();
        long standby, modified, free;
        bool lists = MemLists(ps, out standby, out modified, out free);
        return "M\t" + id + "\t" + pi.PhysicalTotal.ToInt64() * ps + "\t" + pi.PhysicalAvailable.ToInt64() * ps + "\t" + pi.SystemCache.ToInt64() * ps
            + "\t" + pi.CommitTotal.ToInt64() * ps + "\t" + pi.CommitLimit.ToInt64() * ps + "\t" + (lists ? 1 : 0) + "\t" + standby + "\t" + modified + "\t" + free;
    }

    static string Boost(string id, string flags, string excl, int onlyPid)
    {
        var ex = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var e in excl.Split('|')) { var s = e.Trim(); if (s.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) s = s.Substring(0, s.Length - 4); if (s.Length > 0) ex.Add(s); }
        int fg = -1;
        if (flags.IndexOf('f') >= 0)
        {
            uint p;
            GetWindowThreadProcessId(GetForegroundWindow(), out p);
            fg = (int)p;
        }
        EnablePriv("SeDebugPrivilege");
        int trimmed = 0, failed = 0, stby = -1, mod = -1, cache = -1;
        if (flags.IndexOf('t') >= 0)
        {
            foreach (var p in System.Diagnostics.Process.GetProcesses())
            {
                try
                {
                    int pid = p.Id;
                    if (pid <= 4 || pid == fg) continue;
                    if (onlyPid > 0 && pid != onlyPid) continue;
                    if (onlyPid <= 0 && ex.Contains(p.ProcessName)) continue;
                    IntPtr h = OpenProcess(0x1000 | 0x0100, false, pid);
                    if (h == IntPtr.Zero) h = OpenProcess(0x0400 | 0x0100, false, pid);
                    if (h == IntPtr.Zero) { failed++; continue; }
                    if (EmptyWorkingSet(h)) trimmed++; else failed++;
                    CloseHandle(h);
                }
                catch { failed++; }
                finally { p.Dispose(); }
            }
        }
        if (flags.IndexOf('m') >= 0)
        {
            int cmd = MemoryFlushModifiedList;
            mod = EnablePriv("SeProfileSingleProcessPrivilege") && NtSetSystemInformation(SystemMemoryListInformation, ref cmd, 4) == 0 ? 1 : 0;
        }
        if (flags.IndexOf('c') >= 0)
        {
            cache = EnablePriv("SeIncreaseQuotaPrivilege") && SetSystemFileCacheSize(new IntPtr(-1), new IntPtr(-1), 0) ? 1 : 0;
        }
        if (flags.IndexOf('s') >= 0)
        {
            int cmd = MemoryPurgeStandbyList;
            stby = EnablePriv("SeProfileSingleProcessPrivilege") && NtSetSystemInformation(SystemMemoryListInformation, ref cmd, 4) == 0 ? 1 : 0;
        }
        return "B\t" + id + "\t" + trimmed + "\t" + failed + "\t" + stby + "\t" + mod + "\t" + cache;
    }

    static string Clean(object o) { return (o as string ?? "").Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' '); }

    static void CmdLines(string id)
    {
        var sb = new StringBuilder(256 * 1024);
        try
        {
            using (var s = new System.Management.ManagementObjectSearcher("SELECT ProcessId, Name, ExecutablePath, CommandLine FROM Win32_Process"))
            using (var all = s.Get())
            {
                foreach (System.Management.ManagementObject o in all)
                {
                    using (o)
                    {
                        sb.Append("C\t").Append(id).Append('\t').Append(o["ProcessId"]).Append('\t').Append(Clean(o["Name"]))
                          .Append('\t').Append(Clean(o["ExecutablePath"])).Append('\t').Append(Clean(o["CommandLine"])).Append('\n');
                    }
                }
            }
        }
        catch { }
        sb.Append("CEND\t").Append(id).Append('\n');
        lock (OutLock) { Out.Write(sb.ToString()); Out.Flush(); }
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool QueryFullProcessImageNameW(IntPtr h, int flags, StringBuilder buf, ref int size);
    [DllImport("kernel32.dll")]
    static extern bool GetProcessTimes(IntPtr h, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr h);

    [DllImport("kernel32.dll")]
    static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

    [StructLayout(LayoutKind.Sequential)]
    struct MEMSTATUS
    {
        public uint length, load;
        public ulong totalPhys, availPhys, totalPage, availPage, totalVirtual, availVirtual, availExtended;
    }
    [DllImport("kernel32.dll")]
    static extern bool GlobalMemoryStatusEx(ref MEMSTATUS m);

    [StructLayout(LayoutKind.Sequential)]
    struct POWERSTATUS
    {
        public byte acLine, batteryFlag, batteryPercent, systemStatus;
        public int lifeTime, fullLifeTime;
    }
    [DllImport("kernel32.dll")]
    static extern bool GetSystemPowerStatus(out POWERSTATUS p);

    static long NetTotals(out long tx)
    {
        long rx = 0; tx = 0;
        try
        {
            foreach (var ni in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up) continue;
                var t = ni.NetworkInterfaceType;
                if (t == System.Net.NetworkInformation.NetworkInterfaceType.Loopback || t == System.Net.NetworkInformation.NetworkInterfaceType.Tunnel) continue;
                var s = ni.GetIPStatistics();
                rx += s.BytesReceived; tx += s.BytesSent;
            }
        }
        catch { }
        return rx;
    }

    static int Procs(int interval)
    {
        long sIdle = 0, sKernel = 0, sUser = 0, sRx = 0, sTx = 0;
        var watcher = new Thread(delegate ()
        {
            try { Console.OpenStandardInput().CopyTo(Stream.Null); } catch { }
            Environment.Exit(0);
        });
        watcher.IsBackground = true;
        watcher.Start();

        int cores = Environment.ProcessorCount;
        var prev = new Dictionary<int, long>();
        var paths = new Dictionary<int, string>();
        long lastWall = 0;
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        while (true)
        {
            var procs = System.Diagnostics.Process.GetProcesses();
            long wall = DateTime.UtcNow.Ticks;
            double dt = lastWall > 0 ? wall - lastWall : 0;
            var cur = new Dictionary<int, long>();
            var seenPaths = new Dictionary<int, string>();
            var sb = new StringBuilder(64 * 1024);

            long idle, kern, usr, tx;
            double cpuTotal = 0;
            if (GetSystemTimes(out idle, out kern, out usr))
            {
                long busy = (kern - sKernel) + (usr - sUser);
                if (sKernel > 0 && busy > 0) cpuTotal = Math.Max(0, Math.Min(100, (1.0 - (double)(idle - sIdle) / busy) * 100));
                sIdle = idle; sKernel = kern; sUser = usr;
            }
            var ms = new MEMSTATUS();
            ms.length = (uint)Marshal.SizeOf(typeof(MEMSTATUS));
            GlobalMemoryStatusEx(ref ms);
            long rx = NetTotals(out tx);
            double secs = dt > 0 ? dt / 1e7 : 0;
            double rxs = secs > 0 && sRx > 0 ? Math.Max(0, (rx - sRx) / secs) : 0;
            double txs = secs > 0 && sTx > 0 ? Math.Max(0, (tx - sTx) / secs) : 0;
            sRx = rx; sTx = tx;
            POWERSTATUS ps;
            bool hasBat = GetSystemPowerStatus(out ps) && ps.batteryFlag != 128 && ps.batteryFlag != 255 && ps.batteryPercent <= 100;
            sb.Append("S\t").Append(cpuTotal.ToString("0.00", inv)).Append('\t').Append(ms.totalPhys).Append('\t').Append(ms.availPhys)
              .Append('\t').Append(((long)rxs).ToString(inv)).Append('\t').Append(((long)txs).ToString(inv))
              .Append('\t').Append(hasBat ? 1 : 0).Append('\t').Append(ps.batteryPercent).Append('\t').Append(ps.acLine == 1 ? 1 : 0)
              .Append('\t').Append((ps.batteryFlag & 8) != 0 ? 1 : 0).Append('\t').Append(ps.lifeTime).Append('\n');

            foreach (var p in procs)
            {
                try
                {
                    int pid = p.Id;
                    string name = p.ProcessName;
                    long ws = 0;
                    try { ws = p.WorkingSet64; } catch { }
                    double pct = 0;
                    string path = "";
                    IntPtr h = pid > 0 ? OpenProcess(0x1000, false, pid) : IntPtr.Zero;
                    if (h != IntPtr.Zero)
                    {
                        long c, e, k, u;
                        if (GetProcessTimes(h, out c, out e, out k, out u))
                        {
                            cur[pid] = k + u;
                            long pv;
                            if (dt > 0 && prev.TryGetValue(pid, out pv)) pct = Math.Max(0, (k + u - pv) / dt / cores * 100.0);
                        }
                        if (!paths.TryGetValue(pid, out path))
                        {
                            var b = new StringBuilder(1024);
                            int sz = b.Capacity;
                            path = QueryFullProcessImageNameW(h, 0, b, ref sz) ? b.ToString() : "";
                        }
                        CloseHandle(h);
                    }
                    seenPaths[pid] = path ?? "";
                    sb.Append("R\t").Append(pid).Append('\t').Append(pct.ToString("0.00", inv)).Append('\t').Append(ws)
                      .Append('\t').Append(name).Append('\t').Append(path).Append('\n');
                }
                catch { }
                finally { p.Dispose(); }
            }
            sb.Append("END\n");
            lock (OutLock) { Out.Write(sb.ToString()); Out.Flush(); }
            prev = cur;
            paths = seenPaths;
            lastWall = wall;
            Thread.Sleep(interval);
        }
    }

    const uint backgroundMode = 0x00100000;
    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")]
    static extern bool SetPriorityClass(IntPtr h, uint cls);

    static int Main(string[] args)
    {
        Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false), 1 << 16);
        Out.AutoFlush = false;
        bool diskHeavy = args.Length >= 1 && (args[0] == "tree" || args[0] == "serve" || args[0] == "sizes");
        if (!diskHeavy || !SetPriorityClass(GetCurrentProcess(), backgroundMode))
        {
            try { System.Diagnostics.Process.GetCurrentProcess().PriorityClass = System.Diagnostics.ProcessPriorityClass.BelowNormal; } catch { }
        }
        try
        {
            if (args.Length >= 2 && args[0] == "tree") return Tree(args[1]);
            if (args.Length >= 1 && args[0] == "sizes") return Sizes();
            if (args.Length >= 1 && args[0] == "serve") return Serve();
            if (args.Length >= 1 && args[0] == "procs") return Procs(args.Length >= 2 ? int.Parse(args[1]) : 2000);
            Console.Error.WriteLine("usage: fxscan tree <root> | fxscan sizes < paths | fxscan procs [ms]");
            return 2;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.ToString());
            return 1;
        }
    }
}
