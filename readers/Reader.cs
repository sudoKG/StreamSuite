using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// One WebView per channel. The only IPC is a fixed set of commands on stdin
// and snapshots on stdout. The remote site never gets a host object or token.
sealed class Reader : Form {
    readonly WebView2 view = new WebView2();
    readonly Timer timer = new Timer { Interval = 800 };
    readonly string home, site, script;
    readonly Button toggle = new Button { Text = "Hide reader", AutoSize = true };
    bool exiting, reading;

    [STAThread]
    static void Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        Application.EnableVisualStyles();
        Application.Run(new Reader(args));
    }

    Reader(string[] args) {
        home = args[0];
        site = new Uri(home).Host;
        script = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "scan.js"));
        Text = "StreamSuite | " + home;
        Size = new Size(1180, 800);
        MinimumSize = new Size(680, 500);
        StartPosition = FormStartPosition.CenterScreen;
        ShowInTaskbar = false;
        Opacity = 0;
        BackColor = Color.FromArgb(22, 23, 26);
        var toolbar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 37, Padding = new Padding(3) };
        var back = new Button { Text = "Return to channel", AutoSize = true };
        back.Click += (s,e) => NavigateHome();
        toggle.Click += (s,e) => Hide();
        toolbar.Controls.AddRange(new Control[] { back, toggle, new Label {
            AutoSize = true, ForeColor = Color.White, Padding = new Padding(5, 6, 0, 0),
            Text = "Muted. Hiding this window keeps chat connected. Remove the channel to stop."
        }});
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Controls.Add(toolbar);
        FormClosing += (s,e) => {
            if (!exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
        };
        Shown += async (s,e) => {
            Hide();
            Commands();
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, args[1]);
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.IsMuted = true;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.PermissionRequested += (sender, req) => req.State = CoreWebView2PermissionState.Deny;
                core.DownloadStarting += (sender, req) => req.Cancel = true;
                core.NewWindowRequested += (sender, req) => req.Handled = true;
                core.NavigationStarting += (sender, req) => {
                    Uri uri;
                    if (!Uri.TryCreate(req.Uri, UriKind.Absolute, out uri) ||
                        uri.Scheme != "https" || !uri.IsDefaultPort || uri.Host != site) req.Cancel = true;
                };
                core.ProcessFailed += (sender, req) => {
                    if (req.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        req.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) Quit();
                };
                NavigateHome();
                timer.Tick += async (sender, evt) => {
                    if (reading || exiting) return;
                    reading = true;
                    try {
                        var json = await core.ExecuteScriptAsync(script);
                        Console.WriteLine(json);
                    } catch { Console.WriteLine("null"); }
                    finally { reading = false; }
                };
                timer.Start();
            } catch (Exception ex) { Console.Error.WriteLine(ex.GetType().Name); Quit(); }
        };
    }

    void NavigateHome() {
        var core = view.CoreWebView2;
        if (core == null) return;
        if (core.Source == home) core.Reload();
        else core.Navigate(home);
    }
    void Quit() {
        if (exiting) return;
        exiting = true;
        timer.Stop();
        Close();
    }
    async void Commands() {
        try {
            while (!exiting) {
                string cmd = await Task.Run(() => Console.ReadLine());
                if (cmd == null || cmd == "stop") { Quit(); return; }
                if (cmd == "show") {
                    ShowInTaskbar = true;
                    Opacity = 1;
                    WindowState = FormWindowState.Normal;
                    Show();
                    Activate();
                }
                if (cmd == "home" && !Visible) NavigateHome();
                if (cmd.StartsWith("broadcast:") && site == "x.com" &&
                    System.Text.RegularExpressions.Regex.IsMatch(cmd.Substring(10), "^[A-Za-z0-9]{6,64}$"))
                    view.CoreWebView2.Navigate("https://x.com/i/broadcasts/" + cmd.Substring(10));
            }
        } catch { Quit(); }
    }
}
