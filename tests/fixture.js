// UI test bridge. Vite never imports this file.
const mockNames = [
  "Blender",
  "Code",
  "msedge",
  "Telegram",
  "explorer",
  "Spotify",
  "Rasad",
  "System",
  "OneDrive",
  "WindowsTerminal",
  "Discord",
  "RuntimeBroker",
  "SearchHost",
  "Notepad",
  "dwm",
  "firefox",
  "svchost",
  "Calculator",
  "TextInputHost",
  "Code",
];
const mockColors = [
  "#ed8744",
  "#338ee5",
  "#28b7a5",
  "#27ace7",
  "#f9b753",
  "#1abb61",
  "#50d1af",
  "#4fa6e8",
  "#469dec",
  "#51545e",
  "#786def",
];
const mockCPU = [
  12.3, 7.8, 5.6, 3.8, 3.4, 2.1, 1.3, 1.1, 0.9, 0.7, 0.5, 0.3, 0.2,
];
const mockMem = [
  2850, 1723, 1398, 542, 297, 330, 63, 38, 96, 24, 296, 36, 128, 18, 120, 1100,
  57, 51, 108, 94,
];
let n = 0;
let state = "windows";
let ended = new Set();
window.actions = [];
window.startupCalls = [];
window.startupList = [
  [
    "OneDrive",
    "Run",
    "user",
    "enabled",
    '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background',
  ],
  ["Spotify", "Run", "user", "disabled", "Spotify.exe /autostart"],
  [
    "Telegram Desktop.lnk",
    "Startup",
    "user",
    "enabled",
    "C:\\Users\\Test\\Start Menu\\Programs\\Startup\\Telegram Desktop.lnk",
  ],
  ["Discord", "Run", "user", "disabled", "Discord.exe --start-minimized"],
  [
    "Realtek Audio",
    "Run",
    "all",
    "enabled",
    "C:\\Windows\\System32\\RtkAudUService64.exe -background",
  ],
  [
    "Cloud Sync",
    "Run32",
    "all",
    "enabled",
    "C:\\Program Files (x86)\\Cloud Sync\\Sync.exe",
  ],
  ["OneDrive", "Run", "all", "disabled", "OneDrive.exe"],
  [
    "Printer Utility.lnk",
    "Startup",
    "all",
    "unknown",
    "C:\\ProgramData\\Start Menu\\Programs\\Startup\\Printer Utility.lnk",
  ],
].map(([Name, Source, Scope, State, Command], i) => ({
  Name,
  Source,
  Scope,
  Command,
  State,
  NeedsAdmin: Scope === "all",
  Revision: State === "unknown" ? "" : "rev" + i,
}));

window.go = {
  main: {
    App: {
      Info: async () => ({
        Host: "DESKTOP-ORBIT",
        OS: "Windows 11 · 26100",
        CPU: "AMD Ryzen 7 7700X 8-Core Processor",
        GPU: "NVIDIA GeForce RTX 4070",
        Drives: [{ Name: "C:", Size: 1024 ** 4, Free: 484 * 1024 ** 3 }],
      }),
      Sample: async () => {
        const x = (window.testTick = n++),
          At = 1786970700000 + x * 1000;
        const v =
          Math.sin(x * 0.45) * 9 +
          Math.cos(0.8 * x) * 7 +
          Math.sin(x * 0.2) * 4;
        const Processes = mockNames
          .map((name, i) => ({
            Name: name + (name === "System" ? "" : ".exe"),
            PID: i === 7 ? 4 : 1632 + i * 364,
            Stamp: String(1340000 + i),
            Memory: mockMem[i] * 1024 ** 2,
            Private: mockMem[i] * 930000,
            Peak: mockMem[i] * 1300000,
            Session: 1,
            Kind: [7, 14, 16].includes(i)
              ? "system"
              : [4, 8, 11, 12, 18].includes(i)
                ? "background"
                : "apps",
            CPU: mockCPU[i] || 0,
            Read: i === 0 ? 2950300 : Math.round(123405 / (i + 1)),
            Write: i === 1 ? 1014000 : 10000,
            Parent: i === 0 ? 0 : 1632,
            Created: 1786970000000 + i * 1000,
            Threads: 106 - i * 5,
            Handles: 300,
            CPUTime: 98750,
          }))
          .filter((p) => !ended.has(p.PID));
        return {
          Processes,
          At,
          UpTime: 14369 + x,
          CPU: 36 + v + 6 * Math.cos(x * 3),
          GPU: 25 + 10 * Math.sin(x * 0.7) + Math.cos(x * 4) * 6,
          Read: 5200000 + v * 160000,
          Write: 1900000 + 1800000 * Math.cos(x * 1.6),
          Down:
            2450000 + Math.sin(x * 0.35) * 1200000 + 850000 * Math.sin(x * 2),
          Up: 210000,
          Total: 16 * 1024 ** 3,
          Available:
            (6.3 + Math.sin(x * 0.18) * 0.4 + Math.cos(x * 0.68) * 0.22) *
            1024 ** 3,
          Limit: 24 * 1024 ** 3,
          Commit: 12 * 1024 ** 3,
          Cores: Array.from(
            { length: 16 },
            (_, i) => 38 + Math.sin(i * x) * 30,
          ),
          Links: [{ Name: "Wi-Fi", Down: 2724000, Up: 54000 }],
        };
      },
      Icon: async (pid) => {
        const i = (pid - 1632) / 364;
        if (!mockColors[i]) return "";
        const shapes = [
          '<circle cx="17" cy="18" r="7" stroke="white" fill="#2879bd" stroke-width="2"/><path d="M5 11h18M5 22l10-10L10 6" fill="none" stroke="white" stroke-width="3"/>',
          '<path d="m5 11 15 11V9L5 22" stroke="white" stroke-width="4" fill="none"/>',
          '<path d="M25 14Q16 3 6 16Q17 8 15 18Q19 22 25 14M6 17Q6 30 25 23Q12 23 10 16" fill="white"/>',
          '<path d="M5 16 26 7 21 24 14 19 21 12 11 18" fill="white"/>',
          '<path d="M4 10h10l2 3h12v13H4" fill="#fff3ab"/><path d="M4 13h24v4H4" fill="#4a8ee0"/>',
          '<path d="M6 11Q16 7 26 12M7 16Q16 12 24 17M9 21Q16 18 22 22" stroke="#101c27" fill="none" stroke-width="2.4" stroke-linecap="round"/>',
          '<g stroke="#122327" stroke-width="2.4" fill="none"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="5"/><path d="M16 16 26 6"/></g>',
        ];
        return (
          "data:image/svg+xml;base64," +
          btoa(
            '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect x="1" y="1" width="30" height="30" rx="' +
              ([0, 2, 3, 5].includes(i) ? 15 : 7) +
              '" fill="' +
              mockColors[i] +
              '"/>' +
              (shapes[i] || '<circle cx="16" cy="16" r="6" fill="white"/>') +
              "</svg>",
          )
        );
      },
      Details: async (pid) => ({
        Manageable: pid !== 4,
        User: "ORBIT\\Admin",
        Priority: "normal",
        Path: "C:\\Program Files\\Blender\\Blender.exe",
      }),
      ChangeProcess: async (pid, stamp, action) => {
        window.actions.push(action);
        if (action === "end") ended.add(pid);
      },
      Sessions: async () => [
        { ID: 1, User: "Admin", Station: "Console", State: 0 },
      ],
      Services: async () => [
        {
          Name: "Spooler",
          Display: "Print Spooler",
          PID: 0,
          State: 1,
          CanStop: false,
        },
      ],
      ChangeService: async () => window.actions.push("service"),
      Connections: async () => [
        {
          Protocol: "TCPv4",
          Local: "192.0.2.2:34234",
          Remote: "198.51.100.27:443",
          State: "ESTABLISHED",
          PID: 1632,
        },
      ],
      StartupItems: async () => structuredClone(window.startupList),
      ChangeStartup: async (revision, enable) => {
        window.startupCalls.push([revision, enable]);
        if (window.startupError) throw window.startupError;
        const item = window.startupList.find((i) => i.Revision === revision);
        if (!item) throw "startup-changed";
        item.State = enable ? "enabled" : "disabled";
        item.Revision += "x";
      },
      DefaultState: async () => state,
      RequestDefault: async (enable) => {
        window.actions.push("request");
        state = enable ? "rasad" : "windows";
      },
      SaveCSV: async (rows) => {
        window.exported = rows;
        return true;
      },
      OpenTool: async (s) => window.actions.push(s),
    },
  },
};
window.runtime = {
  WindowSetAlwaysOnTop: () => {},
  ClipboardSetText: async () => true,
};
const nativeTimeout = window.setTimeout.bind(window);
window.setTimeout = (fn, ms, ...a) =>
  nativeTimeout(fn, n < 62 && ms > 180 && ms <= 1000 ? 24 : ms, ...a);
