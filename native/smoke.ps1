param([string]$Binary = "$PSScriptRoot/target/release/tempo.exe",[string]$Capture,[switch]$Extended,[string]$MigrationFixture,
    [string]$UpgradeProfile, [switch]$SeedUpgrade, [switch]$FullCatalog)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class TempoWindow {
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window,IntPtr dc,int flags);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr window,int x,int y,int width,int height,bool repaint);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
    [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int size; public Rect monitor,work; public int flags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
    public static void CheckWorkArea(IntPtr window) {
        MonitorInfo info = new MonitorInfo { size=Marshal.SizeOf(typeof(MonitorInfo)) };
        Rect r;
        if (!GetMonitorInfo(MonitorFromWindow(window, 2), ref info) || !GetWindowRect(window, out r))
            throw new Exception("Cannot measure the working area");
        if (r.left < info.work.left || r.top < info.work.top || r.right > info.work.right || r.bottom > info.work.bottom)
            throw new Exception(String.Format("Window {0},{1}..{2},{3} outside work area {4},{5}..{6},{7}",
                r.left, r.top, r.right, r.bottom, info.work.left, info.work.top, info.work.right, info.work.bottom));
    }
    public static void ResizeClient(IntPtr window,int width,int height) {
        Rect r,c;
        double scale = GetDpiForWindow(window)/96.0;
        if (!GetWindowRect(window, out r) || !GetClientRect(window, out c) ||
            !MoveWindow(window,20,20,(int)Math.Round(width*scale)+r.right-r.left-c.right,
                (int)Math.Round(height*scale)+r.bottom-r.top-c.bottom,true))
            throw new Exception("Cannot resize the client");
        if (!GetClientRect(window, out c) || Math.Abs(c.right/scale-width)>1 || Math.Abs(c.bottom/scale-height)>1)
            throw new Exception(String.Format("Requested {0}x{1} logical pixels; got {2}x{3}",width,height,c.right/scale,c.bottom/scale));
    }
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr dialog, int id);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr window, ref Point point);
    public static void BoardMouse(IntPtr window, int x, int y, uint message, bool held) {
        Point pt = new Point { x=x, y=y };
        if (!ScreenToClient(window, ref pt) || !PostMessage(window, message, held ? (IntPtr)1 : IntPtr.Zero,
                (IntPtr)((pt.y << 16) | (pt.x & 65535)))) throw new Exception("Cannot deliver board input");
    }
    public static bool AcceptDialog(IntPtr dialog) {
        var ok = GetDlgItem(dialog, 1); // IDOK. The Open split button doesn't expose UIA Invoke.
        return ok != IntPtr.Zero && PostMessage(ok, 0x00F5, IntPtr.Zero, IntPtr.Zero); // BM_CLICK
    }
}
'@
$profileDir = Join-Path $env:TEMP ('opencode/tempo-smoke-'+[guid]::NewGuid())
if ($UpgradeProfile) {
    # Only the installer sandbox can share a test profile across launches.
    $sandbox = [IO.Path]::GetFullPath((Join-Path $env:TEMP 'opencode'))
    $relative = [IO.Path]::GetRelativePath($sandbox, $UpgradeProfile)
    if ($relative -notmatch '^tempo-install-[a-f0-9-]{36}\\profile$') {throw 'Expected installer test profile'}
    $profileDir = $UpgradeProfile
}
if ($Capture) { $null=New-Item -ItemType Directory -Force -Path $Capture }
$previous=$env:TEMPO_PROFILE
$env:TEMPO_PROFILE=$profileDir
$root=[Windows.Automation.AutomationElement]::RootElement
$tree=[Windows.Automation.TreeScope]::Descendants
$always=[Windows.Automation.Condition]::TrueCondition
function WaitFor([string]$Name) {
    $cond=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,$Name)
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $button=$win.FindFirst($tree,$cond)
        if ($button) {return $button}
        Start-Sleep -Milliseconds 10
    } while (!$p.HasExited -and $timer.ElapsedMilliseconds -lt 8000)
    $visible=($win.FindAll($tree,$always) | ForEach-Object {$_.Current.Name} | Where-Object {$_ -and $_ -notmatch '^[a-h][1-8]'} | Select-Object -Last 32) -join ', '
    throw "Expected $Name. Found: $visible"
}
function InvokeTempo([string]$Name) {
    $button=WaitFor $Name
    try {
        $pattern=$null
        if ($button.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern,[ref]$pattern)) {
            $pattern.Toggle()
        } elseif ($button.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$pattern)) {
            $pattern.Invoke()
        } else { throw 'No supported activation pattern' }
    }
    catch {throw "Cannot activate '$Name' ($($button.Current.ControlType.ProgrammaticName)): $_"}
}
function Snapshot([string]$Name){
    if (!$Capture) {return}
    Start-Sleep -Milliseconds 350
    $r=$win.Current.BoundingRectangle
    $bmp=[Drawing.Bitmap]::new([int]$r.Width,[int]$r.Height)
    $g=[Drawing.Graphics]::FromImage($bmp)
    $dc=$g.GetHdc()
    $null=[TempoWindow]::PrintWindow($p.MainWindowHandle,$dc,2)
    $g.ReleaseHdc($dc)
    $bmp.Save((Join-Path $Capture "tempo-$Name.png"),[Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
}
function CheckBoard {
    $corners = $win.FindAll($tree,$always) | Where-Object {$_.Current.Name -match '^[ah][18]( |$)'}
    if ($corners.Count -ne 4) {throw "Expected four board corners, found $($corners.Count)"}
    $bounds=$win.Current.BoundingRectangle
    $scale=[TempoWindow]::GetDpiForWindow($p.MainWindowHandle)/96
    foreach ($corner in $corners) {
        $r=$corner.Current.BoundingRectangle
        if ($r.Width -le 0 -or $r.Left -lt $bounds.Left -or $r.Right -gt $bounds.Right -or
                $r.Top -lt $bounds.Top -or $r.Bottom -gt ($bounds.Bottom-32*$scale)) {
            throw "Board corner $($corner.Current.Name) at $r outside $bounds"
        }
    }
}
function CheckVisible([string]$Name, [switch]$English) {
    $r=(WaitFor $Name).Current.BoundingRectangle
    $nav=(WaitFor ($English ? 'Settings' : 'Cài đặt')).Current.BoundingRectangle
    $footer=(WaitFor ($English ? 'Saved on this device' : 'Đã lưu trên máy')).Current.BoundingRectangle
    $bounds=$win.Current.BoundingRectangle
    if ($r.IsEmpty -or $r.Width -le 0 -or $r.Height -le 0 -or $r.Top -lt $nav.Bottom -or
        $r.Bottom -gt $footer.Top -or $r.Left -lt $bounds.Left -or $r.Right -gt $bounds.Right) {
        throw "'$Name' at $r outside the visible workspace between $nav and $footer"
    }
}
function WaitOrientation([bool]$Flipped) {
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $pawn = (WaitFor 'e2 White Pawn').Current.BoundingRectangle
        $target = (WaitFor 'e4').Current.BoundingRectangle
        if (($pawn.Top -lt $target.Top) -eq $Flipped) {return}
        Start-Sleep -Milliseconds 30
    } while ($timer.ElapsedMilliseconds -lt 2500)
    throw 'Expected updated board orientation'
}
function StartTempo {
    $t=[Diagnostics.Stopwatch]::StartNew()
    $script:p=[Diagnostics.Process]::Start((Resolve-Path $Binary).Path)
    $cond=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,$p.Id)
    do {
        $script:win=$root.FindFirst([Windows.Automation.TreeScope]::Children,$cond)
        if (!$win) {Start-Sleep -Milliseconds 30}
    } while (!$win -and !$p.HasExited -and $t.ElapsedMilliseconds -lt 12000)
    if (!$win){throw 'No Tempo window'}
}
function CloseTempo {
    if (!$script:p) {return}
    $proc=$script:p
    $script:p=$null
    try {
        if ($proc.HasExited) {throw "Tempo terminated unexpectedly ($($proc.ExitCode))"}
        $null=$proc.CloseMainWindow()
        if (!$proc.WaitForExit(6000)) {
            $proc.Kill()
            $proc.WaitForExit()
            throw 'Tempo did not close normally'
        }
        if ($null -eq $proc.ExitCode -or $proc.ExitCode -ne 0) {throw "Tempo exited $($proc.ExitCode)"}
    } finally { $proc.Dispose() }
}
function TestPuzzleSwitches {
    $durations = [Collections.Generic.List[double]]::new()
    $p.Refresh()
    $baseline=$p.WorkingSet64
    foreach ($round in 1..25) {
        foreach ($pair in @(@('Next','g6 White Queen'),@('Back','a1 White Rook'))) {
            $control = WaitFor $pair[0]
            $invoke = $control.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
            $timer = [Diagnostics.Stopwatch]::StartNew()
            $invoke.Invoke()
            $null = WaitFor $pair[1]
            $durations.Add($timer.Elapsed.TotalMilliseconds)
        }
    }
    $durations.Sort()
    $p.Refresh()
    "50 puzzle switches via UI Automation: median $([math]::Round($durations[24],1)) ms, p95 $([math]::Round($durations[47],1)) ms; working set change $([math]::Round(($p.WorkingSet64-$baseline)/1MB,1)) MiB"
}
function DragPiece([string]$From, [string]$To) {
    $a=(WaitFor $From).Current.BoundingRectangle
    $b=(WaitFor $To).Current.BoundingRectangle
    $x=[int]($a.Left+$a.Width/2)
    $y=[int]($a.Top+$a.Height/2)
    $destX=[int]($b.Left+$b.Width/2)
    $destY=[int]($b.Top+$b.Height/2)
    $handle=$p.MainWindowHandle
    [TempoWindow]::BoardMouse($handle,$x,$y,0x200,$false)
    [TempoWindow]::BoardMouse($handle,$x,$y,0x201,$true)
    foreach ($i in 1..6) {
        [TempoWindow]::BoardMouse($handle,$x+($destX-$x)*$i/6,$y+($destY-$y)*$i/6,0x200,$true)
        Start-Sleep -Milliseconds 24
    }
    [TempoWindow]::BoardMouse($handle,$destX,$destY,0x202,$false)
}
function PressKey([int]$Code) {
    # Direct messages to the test window keep keyboard input out of other apps.
    $null=[TempoWindow]::PostMessage($p.MainWindowHandle,0x100,$Code,1)
    $null=[TempoWindow]::PostMessage($p.MainWindowHandle,0x101,$Code,1)
}
function FindTestEngine {
    $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.Id) AND Name='stockfish-windows-x86-64.exe'")
    if ($children.Count -ne 1) {throw "Expected one Stockfish child, found $($children.Count)"}
    return Get-Process -Id $children[0].ProcessId -ErrorAction Stop
}
function AssertSwitch([string]$Name, [switch]$Off) {
    $expected = $Off ? [Windows.Automation.ToggleState]::Off : [Windows.Automation.ToggleState]::On
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $control=WaitFor $Name
        $toggle=$control.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
        if ($toggle.Current.ToggleState -eq $expected) {return}
        Start-Sleep -Milliseconds 50
    } while ($timer.ElapsedMilliseconds -lt 2500)
    throw "Expected '$Name' to be $expected"
}
function SelectFile([string]$Path, [switch]$ConfirmImport) {
    # Only interact with dialogs created by this disposable test process.
    $owner = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,$p.Id)
    $edit = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $submitted = $false
    $seen = @{}
    do {
        foreach ($dialog in $root.FindAll([Windows.Automation.TreeScope]::Children,$owner)) {
            $seen[$dialog.Current.NativeWindowHandle]=$dialog.Current.ClassName
            if ($dialog.Current.ClassName -ne '#32770') {continue}
            $fields = $dialog.FindAll($tree,$edit)
            $field = $fields | Where-Object { $_.Current.AutomationId -in '1148','1001' } | Select-Object -First 1
            $seen[$dialog.Current.NativeWindowHandle] = 'Edits: ' + (($fields | ForEach-Object { $_.Current.AutomationId }) -join ',')
            if (!$submitted -and $field) {
                $value = $field.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
                $value.SetValue($Path)
                if ($value.Current.Value -ne $Path) {throw 'File dialog did not select the requested path'}
                if (![TempoWindow]::AcceptDialog($dialog.Current.NativeWindowHandle)) {throw 'Could not submit file selection'}
                if (!$ConfirmImport) {return}
                $submitted = $true
            } elseif ($submitted -and $dialog.Current.Name -eq 'Tempo Chess' -and !$field) {
                if (![TempoWindow]::AcceptDialog($dialog.Current.NativeWindowHandle)) {throw 'Could not confirm import'}
                return
            }
        }
        Start-Sleep -Milliseconds 80
    } while ($timer.ElapsedMilliseconds -lt 10000)
    throw "Tempo file dialog failed (submitted: $submitted; classes: $($seen.Values -join ', '))"
}
function TestMigration {
    $backup = Join-Path $profileDir 'test-guest.sqlite'
    InvokeTempo 'Settings'
    InvokeTempo 'Back up guest data'
    SelectFile $backup
    $null=WaitFor 'Saved locally'
    if (!(Test-Path -LiteralPath $backup)) {throw 'Backup file missing'}
    InvokeTempo 'Import guest data'
    SelectFile (Resolve-Path $MigrationFixture).Path -ConfirmImport
    $null=WaitFor 'Đã lưu trên máy'
    AssertSwitch 'Tiếng Việt'
    AssertSwitch 'Âm thanh' -Off
    InvokeTempo 'Trang chủ'
    $null=WaitFor 'Đến hạn ôn: 1'
    InvokeTempo 'Tiếp tục học'
    $null=WaitFor 'c3 Trắng Xe'
    InvokeTempo 'Cài đặt'
    InvokeTempo 'Nhập dữ liệu khách'
    SelectFile $backup -ConfirmImport
    $null=WaitFor 'Saved locally'
    InvokeTempo 'Home'
    $null=WaitFor 'Reviews due: 0'
    InvokeTempo 'Continue lesson'
    $null=WaitFor 'e2 White Pawn'
    if (@(Get-ChildItem "$profileDir/before-import-*.sqlite").Count -ne 2) {throw 'Expected two safety backups'}
    'Electron guest import, opening review, native backup and restore passed'
}
function TestCatalog {
    $json = node "$PSScriptRoot/catalog-test.mjs"
    if ($LASTEXITCODE) {throw 'Could not generate expected catalog moves'}
    $plan = $json | ConvertFrom-Json
    InvokeTempo 'Settings'
    foreach ($option in 'Move sounds','Animations') {
        InvokeTempo $option
        AssertSwitch $option -Off
    }
    $moves=0
    foreach ($page in 'Learn','Openings','Puzzles') {
        InvokeTempo $page
        $count=0
        $p.Refresh()
        $baseline=$p.WorkingSet64
        $timer=[Diagnostics.Stopwatch]::StartNew()
        foreach ($item in $plan.$page) {
            try {
                $null=WaitFor $item.ready
                $null=WaitFor 'Your move'
                foreach ($action in $item.actions) {
                    InvokeTempo $action.from
                    InvokeTempo $action.to
                    if ($action.promotion) {
                        $null=WaitFor 'Promote to'
                        InvokeTempo $action.promotion
                    }
                    $null=WaitFor $action.after
                    $moves++
                }
                $null=WaitFor 'Complete'
                $count++
                if ($count -lt $plan.$page.Count) {InvokeTempo 'Next'}
            } catch {throw "$page $($item.id) after $moves learner moves: $_"}
        }
        $p.Refresh()
        $delta=[math]::Round(($p.WorkingSet64-$baseline)/1MB,1)
        "$page passed: $count items in $([math]::Round($timer.Elapsed.TotalSeconds,1)) s, working set change $delta MiB"
    }
    CloseTempo
    StartTempo
    $null=WaitFor 'Continue lesson'
    $null=WaitFor 'Learn: 26 / 26'
    $null=WaitFor 'Solved / attempts: 1003 / 1003'
    InvokeTempo 'Settings'
    InvokeTempo 'Tiếng Việt'
    $null=WaitFor 'Phím tắt'
    InvokeTempo 'Trang chủ'
    $null=WaitFor 'Bài học: 26 / 26'
    InvokeTempo 'Tiếp tục học'
    $last=(Get-Content -Raw -LiteralPath "$PSScriptRoot/../lib/course.vi.json" | ConvertFrom-Json)[-1]
    foreach ($field in 'title','text','task') { $null=WaitFor $last.$field }
    "Full catalog passed: $moves learner moves, progress after restart and Vietnamese lesson text verified"
}
try {
    $t=[Diagnostics.Stopwatch]::StartNew()
    StartTempo
    $null=WaitFor 'Continue lesson'
    if ($UpgradeProfile) {
        if ($SeedUpgrade) {
            InvokeTempo 'Puzzles'
            $null=WaitFor 'Replay solution'
            InvokeTempo 'a1 White Rook'
            InvokeTempo 'a8'
            $null=WaitFor 'Complete'
            InvokeTempo 'Settings'
            InvokeTempo 'Dark theme'
        } else {
            $null=WaitFor 'Practice again'
            InvokeTempo 'Settings'
        }
        AssertSwitch 'Dark theme'
        CloseTempo
        return
    }
    if ($MigrationFixture) {
        TestMigration
        CloseTempo
        return
    }
    if ($FullCatalog) {
        TestCatalog
        CloseTempo
        return
    }
    $p.Refresh()
    "Home UI available: $($t.ElapsedMilliseconds) ms, $([math]::Round($p.WorkingSet64/1MB,1)) MiB"
    if ($Extended) {
        [TempoWindow]::CheckWorkArea($p.MainWindowHandle)
        Start-Sleep -Milliseconds 800
        $p.Refresh()
        $beforeCpu=$p.TotalProcessorTime.TotalMilliseconds
        $sample=[Diagnostics.Stopwatch]::StartNew()
        Start-Sleep -Milliseconds 3000
        $p.Refresh()
        $cpu=100*($p.TotalProcessorTime.TotalMilliseconds-$beforeCpu)/$sample.ElapsedMilliseconds
        "Idle: $([math]::Round($cpu/[Environment]::ProcessorCount,2))% of machine CPU ($([math]::Round($cpu,2))% of one core), $([math]::Round($p.WorkingSet64/1MB,1)) MiB; DPI: $([TempoWindow]::GetDpiForWindow($p.MainWindowHandle))"
    }
    Snapshot 'home'
    if ($Extended) {
        $previewSquares = $win.FindAll($tree,$always) | Where-Object { $_.Current.Name -match '^[a-h][1-8]( |$)' }
        if ($previewSquares) {throw 'Decorative lesson preview exposed individual board squares'}
        $initial=$win.Current.BoundingRectangle
        [TempoWindow]::ResizeClient($p.MainWindowHandle,480,280)
        Start-Sleep -Milliseconds 350
        CheckVisible 'Continue lesson' -English
        Snapshot 'compact-home'
    }
    InvokeTempo 'Continue lesson'
    $null=WaitFor 'Show hint'
    if ($Extended) {
        CheckBoard
        InvokeTempo 'Browse'
        $null=WaitFor 'Back to board'
        foreach ($i in 1..7) {PressKey 9; Start-Sleep -Milliseconds 100}
        $lesson='05  Combine two directions'
        CheckVisible $lesson -English
        if (!(WaitFor $lesson).Current.HasKeyboardFocus) {throw 'Keyboard focus did not follow the lesson list'}
        Snapshot 'compact-library'
        PressKey 27
        $null=WaitFor 'Browse'
        PressKey 9
        Start-Sleep -Milliseconds 250
        CheckVisible 'Your move' -English
        CheckBoard
        Snapshot 'compact-learn'
        PressKey 27
        $null=[TempoWindow]::MoveWindow($p.MainWindowHandle,$initial.Left,$initial.Top,$initial.Width,$initial.Height,$true)
        Start-Sleep -Milliseconds 350
        'Compact Home, lesson list and keyboard move entry passed'
    }
    Snapshot 'learn'
    if ($Extended) {
        CheckBoard
        $firstLesson = (Get-Content -Raw -LiteralPath "$PSScriptRoot/../lib/course.json" | ConvertFrom-Json)[0]
        foreach ($field in 'title','text','task') { $null=WaitFor $firstLesson.$field }
        $browse = $win.FindAll($tree,$always) | Where-Object {$_.Current.Name -eq 'Browse'}
        if ($browse) { InvokeTempo 'Browse' }
        InvokeTempo 'Collapse Board basics'
        InvokeTempo 'Expand Board basics'
        $null=WaitFor '01  Read the board'
        if ($browse) {InvokeTempo 'Back to board'; $null=WaitFor 'Flip'}
        InvokeTempo 'Show hint'
        $null=WaitFor $firstLesson.hint
        InvokeTempo 'Flip'
        WaitOrientation $true
        DragPiece 'e2 White Pawn' 'e4'
        $null=WaitFor 'e4 White Pawn'
        InvokeTempo 'Retry'
        WaitOrientation $false
        'Flipped drag passed'
    }
    InvokeTempo 'e2 White Pawn'
    $feedback=[Diagnostics.Stopwatch]::StartNew()
    InvokeTempo 'e4'
    $null=WaitFor 'e4 White Pawn'
    "Move visible via UI Automation: $($feedback.ElapsedMilliseconds) ms"
    $null=WaitFor 'Complete'
    if ($Extended) {
        $null=WaitFor $firstLesson.why
        if ((WaitFor 'e4 White Pawn').Current.ControlType -ne [Windows.Automation.ControlType]::Text) {
            throw 'Expected read-only square to be exposed as text'
        }
        'Lesson instructions, hint, explanation and read-only squares exposed to UI Automation'
    }
    InvokeTempo 'Next'
    InvokeTempo 'Puzzles'
    $null=WaitFor 'Replay solution'
    if ($Extended) { TestPuzzleSwitches }
    InvokeTempo 'a1 White Rook'
    InvokeTempo 'a8'
    $null=WaitFor 'a8 White Rook'
    if ($Extended) {
        InvokeTempo 'Replay solution'
        InvokeTempo 'Next move'
        $null=WaitFor 'a8 White Rook'
        InvokeTempo 'Back one move'
        $null=WaitFor 'a1 White Rook'
    }
    InvokeTempo 'Openings'
    InvokeTempo 'Guided'
    InvokeTempo 'e2 White Pawn'
    InvokeTempo 'e4'
    $null=WaitFor 'e5 Black Pawn'
    Snapshot 'openings'
    InvokeTempo 'Play'
    $null=WaitFor 'Beginner'
    InvokeTempo 'e2 White Pawn'
    $engine=[Diagnostics.Stopwatch]::StartNew()
    InvokeTempo 'e4'
    $null=WaitFor 'Resign'
    $null=WaitFor 'White to move'
    "Bot response: $($engine.ElapsedMilliseconds) ms"
    if ($Extended) {
        $child=FindTestEngine
        "Stockfish working set after first response: $([math]::Round($child.WorkingSet64/1MB,1)) MiB"
        # Simulate a crash of this test instance's engine while idle. The next
        # request should transparently restart it and complete the game turn.
        $child.Kill()
        $child.WaitForExit()
        InvokeTempo 'New game'
        $null=WaitFor 'e2 White Pawn'
        InvokeTempo 'd2 White Pawn'
        InvokeTempo 'd4'
        $null=WaitFor 'd4 White Pawn'
        $null=WaitFor 'Resign'
        $null=WaitFor 'White to move'
        $engineAfterRestart=FindTestEngine
        if ($child.Id -eq $engineAfterRestart.Id) {throw 'Expected replacement engine process'}
        'Stockfish recovery passed'
    }
    InvokeTempo 'Resign'
    $null=WaitFor 'Result   0-1'
    $null=WaitFor 'Last engine search · Black'
    InvokeTempo 'Home'
    $null=WaitFor 'Copy PGN'
    $null=WaitFor 'Practice again'
    if ($Extended -and !$engineAfterRestart.WaitForExit(3000)) {throw 'Stockfish stayed resident outside Play'}
    Snapshot 'history'
    InvokeTempo 'Settings'
    InvokeTempo 'Dark theme'
    AssertSwitch 'Dark theme'
    Snapshot 'settings'
    if ($Extended) {
        InvokeTempo 'Animations'
        AssertSwitch 'Animations' -Off
        InvokeTempo 'Letter pieces'
        AssertSwitch 'Letter pieces'
    }
    InvokeTempo 'Tiếng Việt'
    if ($Extended) { $null=WaitFor 'Phím tắt' }
    InvokeTempo 'Bài tập'
    $null=WaitFor 'Xem lời giải'
    if ($Extended) {
        foreach ($size in @(@(1366,768),@(1920,1080),@(2560,1440),@(3840,2160),@(1000,780))) {
            if (![TempoWindow]::MoveWindow($p.MainWindowHandle,0,0,$size[0],$size[1],$true)) {throw 'Resize failed'}
            Start-Sleep -Milliseconds 350
            CheckBoard
            "Requested $($size[0]) x $($size[1]); board corners visible at $($win.Current.BoundingRectangle.Width) x $($win.Current.BoundingRectangle.Height)"
        }
        # 1366x768 at 200% with a 48 DIP taskbar and room for window borders.
        foreach ($size in @(@(659,288),@(480,280),@(480,488))) {
            [TempoWindow]::ResizeClient($p.MainWindowHandle,$size[0],$size[1])
            Start-Sleep -Milliseconds 350
            CheckBoard
            CheckVisible 'Trắng'
            CheckVisible 'Danh sách'
            Snapshot "compact-$($size[1])"
        }
        'Compact client sizes, controls and orientation passed'
    }
    $null=[TempoWindow]::MoveWindow($p.MainWindowHandle,50,50,520,680,$true)
    Snapshot 'small'
    if ($Extended) { Start-Sleep -Milliseconds 300; CheckBoard; CheckVisible 'Trắng' }
    InvokeTempo 'Danh sách'
    if ($Extended) {
        $null=WaitFor 'Quay lại bàn cờ'
        PressKey 27
        $null=WaitFor 'Xem lời giải'
        PressKey 13
        $null=WaitFor 'Quay lại bàn cờ'
        'Drawer Escape and keyboard focus restoration passed'
    }
    InvokeTempo 'Quay lại bàn cờ'
    $null=WaitFor 'Xem lời giải'
    if ($Extended) {
        PressKey 9
        Start-Sleep -Milliseconds 250
        Snapshot 'move-focus'
        CheckVisible 'Nước đi'
        foreach ($letter in 'a1a8'.ToCharArray()) {
            $null=[TempoWindow]::PostMessage($p.MainWindowHandle,0x102,[int]$letter,1)
        }
        PressKey 13
        $null=WaitFor 'Hoàn thành'
        $null=WaitFor 'a8 Trắng Xe'
        'Keyboard-only puzzle completion passed'
    }
    CloseTempo
    $t.Restart()
    StartTempo
    $null=WaitFor 'Tiếp tục học'
    "Restart with saved progress: $($t.ElapsedMilliseconds) ms"
    $null=WaitFor 'Sao chép PGN'
    InvokeTempo 'Cài đặt'
    AssertSwitch 'Giao diện tối'
    AssertSwitch 'Tiếng Việt'
    if ($Extended) {
        AssertSwitch 'Chuyển động' -Off
        AssertSwitch 'Quân dạng chữ'
    }
    CloseTempo
    'Desktop smoke passed'
} catch {
    $failure = $_
    throw
} finally {
    $env:TEMPO_PROFILE=$previous
    try { CloseTempo } catch { if (!$failure) {throw} }
    finally { if (!$UpgradeProfile -and (Test-Path $profileDir)) { Remove-Item -Recurse -Force -LiteralPath $profileDir } }
}
