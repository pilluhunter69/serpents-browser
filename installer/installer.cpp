// The installer of Serpents Browser.
//
// Chromium's own setup.exe does the real work: it copies the browser, creates
// the shortcuts and registers the program with Windows. This program carries
// setup.exe and the browser files at its end (see build/package.py), unpacks
// them to a temporary folder, runs the setup and shows a window meanwhile.
//
// Run it with "/silent" to install without a window.
#include <windows.h>
#include <objidl.h>
#include <gdiplus.h>
#include <dwmapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <windowsx.h>

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

#include "resource.h"

namespace {

constexpr int kWidth = 520;
constexpr int kHeight = 320;
constexpr Gdiplus::ARGB kBackground = 0xFF0B0B0B;
constexpr Gdiplus::ARGB kBorder = 0xFF2A2A2A;
constexpr Gdiplus::ARGB kText = 0xFFFFFFFF;
constexpr Gdiplus::ARGB kMuted = 0xFFA8A8A8;

constexpr UINT kFinished = WM_APP + 1;  // wParam: exit code of the installation
constexpr UINT_PTR kFrameTimer = 1;
constexpr UINT_PTR kCloseTimer = 2;

// The end of this file: the two files it carries, and this record.
struct Footer {
  uint64_t setup_size;
  uint64_t archive_size;
  char mark[8];
};
constexpr char kMark[8] = {'S', 'E', 'R', 'P', 'E', 'N', 'T', '1'};

// Problems of this program itself. The setup has its own, smaller codes.
enum Failure : DWORD {
  kDamaged = 1001,
  kNoTemporaryFolder = 1002,
  kCannotUnpack = 1003,
  kCannotStart = 1004,
};

// Answers of setup.exe that mean the browser is installed and up to date:
// first install, same version again, updated, and updated while it is open.
bool IsSuccess(DWORD code) {
  return code == 0 || code == 1 || code == 2 || code == 30;
}

struct HandleCloser {
  void operator()(HANDLE handle) const { CloseHandle(handle); }
};
using Handle = std::unique_ptr<void, HandleCloser>;

Handle OpenFileHandle(const std::wstring& path, DWORD access, DWORD creation) {
  HANDLE file = CreateFileW(path.c_str(), access, FILE_SHARE_READ, nullptr, creation, FILE_ATTRIBUTE_NORMAL, nullptr);
  return Handle(file == INVALID_HANDLE_VALUE ? nullptr : file);
}

bool ReadExactly(HANDLE file, void* data, DWORD size) {
  DWORD read = 0;
  return ReadFile(file, data, size, &read, nullptr) && read == size;
}

bool CopyPart(HANDLE source, uint64_t size, const std::wstring& target) {
  const Handle file = OpenFileHandle(target, GENERIC_WRITE, CREATE_ALWAYS);
  if (!file) {
    return false;
  }
  std::vector<char> buffer(1 << 20);
  while (size > 0) {
    const DWORD part = static_cast<DWORD>(std::min<uint64_t>(size, buffer.size()));
    DWORD written = 0;
    if (!ReadExactly(source, buffer.data(), part) ||
        !WriteFile(file.get(), buffer.data(), part, &written, nullptr) || written != part) {
      return false;
    }
    size -= part;
  }
  return true;
}

// A folder only this installation uses. Deleted again at the end.
class TemporaryFolder {
 public:
  TemporaryFolder() {
    wchar_t base[MAX_PATH + 1];
    GUID id;
    wchar_t name[40];
    if (GetTempPathW(MAX_PATH + 1, base) && SUCCEEDED(CoCreateGuid(&id)) && StringFromGUID2(id, name, 40)) {
      const std::wstring path = std::wstring(base) + L"Serpents Browser " + name;
      if (CreateDirectoryW(path.c_str(), nullptr)) {
        path_ = path;
      }
    }
  }
  ~TemporaryFolder() {
    for (const auto& file : files_) {
      DeleteFileW(file.c_str());
    }
    if (!path_.empty()) {
      RemoveDirectoryW(path_.c_str());
    }
  }
  bool exists() const { return !path_.empty(); }
  std::wstring Add(const wchar_t* name) {
    files_.push_back(path_ + L"\\" + name);
    return files_.back();
  }

 private:
  std::wstring path_;
  std::vector<std::wstring> files_;
};

DWORD Install() {
  wchar_t self[32768];
  if (!GetModuleFileNameW(nullptr, self, ARRAYSIZE(self))) {
    return kDamaged;
  }
  const Handle file = OpenFileHandle(self, GENERIC_READ, OPEN_EXISTING);
  Footer footer;
  LARGE_INTEGER size;
  LARGE_INTEGER position;
  if (!file || !GetFileSizeEx(file.get(), &size)) {
    return kDamaged;
  }
  position.QuadPart = size.QuadPart - static_cast<LONGLONG>(sizeof(footer));
  if (!SetFilePointerEx(file.get(), position, nullptr, FILE_BEGIN) || !ReadExactly(file.get(), &footer, sizeof(footer)) ||
      memcmp(footer.mark, kMark, sizeof(kMark)) != 0) {
    return kDamaged;
  }
  position.QuadPart -= static_cast<LONGLONG>(footer.setup_size + footer.archive_size);
  if (position.QuadPart <= 0 || !SetFilePointerEx(file.get(), position, nullptr, FILE_BEGIN)) {
    return kDamaged;
  }

  TemporaryFolder folder;
  if (!folder.exists()) {
    return kNoTemporaryFolder;
  }
  // The setup looks for a file of this name next to itself.
  const std::wstring setup = folder.Add(L"setup.exe");
  const std::wstring archive = folder.Add(L"chrome.packed.7z");
  if (!CopyPart(file.get(), footer.setup_size, setup) || !CopyPart(file.get(), footer.archive_size, archive)) {
    return kCannotUnpack;
  }

  std::wstring command = L"\"" + setup + L"\" --do-not-launch-chrome";
  STARTUPINFOW startup = {sizeof(startup)};
  PROCESS_INFORMATION process = {};
  if (!CreateProcessW(setup.c_str(), command.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup, &process)) {
    return kCannotStart;
  }
  const Handle running(process.hProcess);
  const Handle thread(process.hThread);
  WaitForSingleObject(running.get(), INFINITE);
  DWORD code = kCannotStart;
  GetExitCodeProcess(running.get(), &code);
  return code;
}

DWORD WINAPI InstallThread(void* window) {
  PostMessageW(static_cast<HWND>(window), kFinished, Install(), 0);
  return 0;
}

void OpenBrowser() {
  wchar_t folder[MAX_PATH];
  if (FAILED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, SHGFP_TYPE_CURRENT, folder))) {
    return;
  }
  const std::wstring application = std::wstring(folder) + L"\\Serpents Browser\\Application";
  ShellExecuteW(nullptr, L"open", (application + L"\\chrome.exe").c_str(), nullptr, application.c_str(), SW_SHOWNORMAL);
}

class SetupWindow {
 public:
  bool Create(HINSTANCE instance) {
    LoadPicture(instance);
    WNDCLASSEXW type = {sizeof(type)};
    type.lpfnWndProc = &SetupWindow::Procedure;
    type.hInstance = instance;
    type.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(IDI_SETUP));
    type.hCursor = LoadCursorW(nullptr, reinterpret_cast<LPCWSTR>(IDC_ARROW));
    type.lpszClassName = L"SerpentsBrowserSetup";
    RegisterClassExW(&type);

    MONITORINFO monitor = {sizeof(monitor)};
    POINT cursor;
    GetCursorPos(&cursor);
    GetMonitorInfoW(MonitorFromPoint(cursor, MONITOR_DEFAULTTOPRIMARY), &monitor);
    window_ = CreateWindowExW(WS_EX_APPWINDOW, type.lpszClassName, L"Serpents Browser Setup", WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU,
                              monitor.rcWork.left, monitor.rcWork.top, 1, 1, nullptr, nullptr, instance, this);
    if (!window_) {
      return false;
    }
    scale_ = GetDpiForWindow(window_) / 96.0f;
    const int width = static_cast<int>(kWidth * scale_);
    const int height = static_cast<int>(kHeight * scale_);
    const RECT& area = monitor.rcWork;
    SetWindowPos(window_, nullptr, (area.left + area.right - width) / 2, (area.top + area.bottom - height) / 2, width, height, SWP_NOZORDER);
    const DWORD round = 2;           // DWMWCP_ROUND
    constexpr DWORD kCorners = 33;   // DWMWA_WINDOW_CORNER_PREFERENCE, since Windows 11
    DwmSetWindowAttribute(window_, kCorners, &round, sizeof(round));
    ShowWindow(window_, SW_SHOW);
    SetTimer(window_, kFrameTimer, 16, nullptr);
    started_ = GetTickCount64();
    const Handle thread(CreateThread(nullptr, 0, &InstallThread, window_, 0, nullptr));
    return thread != nullptr;
  }

  DWORD result() const { return result_; }

 private:
  enum class State { kInstalling, kDone, kFailed };

  static LRESULT CALLBACK Procedure(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == WM_NCCREATE) {
      SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams));
    }
    auto* const self = reinterpret_cast<SetupWindow*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    return self ? self->OnMessage(window, message, wparam, lparam) : DefWindowProcW(window, message, wparam, lparam);
  }

  LRESULT OnMessage(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    switch (message) {
      case WM_ERASEBKGND:
        return 1;
      case WM_PAINT:
        Paint(window);
        return 0;
      case WM_TIMER:
        if (wparam == kCloseTimer) {
          DestroyWindow(window);
        } else {
          InvalidateRect(window, nullptr, FALSE);
        }
        return 0;
      case kFinished:
        result_ = static_cast<DWORD>(wparam);
        if (IsSuccess(result_)) {
          state_ = State::kDone;
          OpenBrowser();
          SetTimer(window, kCloseTimer, 1200, nullptr);
        } else {
          state_ = State::kFailed;
          KillTimer(window, kFrameTimer);
        }
        InvalidateRect(window, nullptr, FALSE);
        return 0;
      case WM_NCHITTEST:
        // The whole window can be dragged, except the button.
        return IsOverButton(window, GET_X_LPARAM(lparam), GET_Y_LPARAM(lparam)) ? HTCLIENT : HTCAPTION;
      case WM_LBUTTONUP:
      case WM_KEYDOWN:
        if (state_ == State::kFailed && (message == WM_LBUTTONUP || wparam == VK_RETURN || wparam == VK_ESCAPE || wparam == VK_SPACE)) {
          DestroyWindow(window);
        }
        return 0;
      case WM_CLOSE:
        // Stopping halfway would leave a broken browser behind.
        if (state_ != State::kInstalling) {
          DestroyWindow(window);
        }
        return 0;
      case WM_DESTROY:
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(window, message, wparam, lparam);
  }

  Gdiplus::RectF Button() const { return {kWidth / 2.0f - 50, kHeight - 56.0f, 100, 34}; }

  bool IsOverButton(HWND window, int x, int y) const {
    POINT point = {x, y};
    ScreenToClient(window, &point);
    return state_ == State::kFailed && Button().Contains(point.x / scale_, point.y / scale_);
  }

  void LoadPicture(HINSTANCE instance) {
    const HRSRC entry = FindResourceW(instance, MAKEINTRESOURCEW(IDR_PICTURE), reinterpret_cast<LPCWSTR>(RT_RCDATA));
    if (!entry) {
      return;
    }
    IStream* const stream = SHCreateMemStream(static_cast<const BYTE*>(LockResource(LoadResource(instance, entry))), SizeofResource(instance, entry));
    if (stream) {
      picture_.reset(Gdiplus::Image::FromStream(stream));
      stream->Release();
    }
  }

  void Paint(HWND window) {
    PAINTSTRUCT paint;
    const HDC screen = BeginPaint(window, &paint);
    RECT area;
    GetClientRect(window, &area);
    Gdiplus::Bitmap frame(area.right, area.bottom, PixelFormat32bppPARGB);
    Draw(frame);
    Gdiplus::Graphics(screen).DrawImage(&frame, 0, 0, area.right, area.bottom);
    EndPaint(window, &paint);
  }

  void Draw(Gdiplus::Bitmap& frame) {
    using namespace Gdiplus;
    Graphics canvas(&frame);
    canvas.Clear(Color(kBackground));
    canvas.ScaleTransform(scale_, scale_);
    canvas.SetInterpolationMode(InterpolationModeHighQualityBicubic);
    canvas.SetPixelOffsetMode(PixelOffsetModeHighQuality);
    canvas.SetSmoothingMode(SmoothingModeAntiAlias);
    canvas.SetTextRenderingHint(TextRenderingHintAntiAliasGridFit);
    if (picture_) {
      canvas.DrawImage(picture_.get(), 0.0f, 0.0f, static_cast<REAL>(kWidth), kWidth * static_cast<REAL>(picture_->GetHeight()) / picture_->GetWidth());
    }

    const Font font(L"Segoe UI", 14, FontStyleRegular, UnitPixel);
    StringFormat centered;
    centered.SetAlignment(StringAlignmentCenter);
    const SolidBrush muted{Color(kMuted)};
    if (state_ == State::kFailed) {
      const std::wstring text = Problem();
      canvas.DrawString(text.c_str(), -1, &font, RectF(40, 212, kWidth - 80, 46), &centered, &muted);
      const RectF button = Button();
      const SolidBrush white{Color(kText)};
      canvas.FillRectangle(&white, button);
      const SolidBrush black{Color(kBackground)};
      centered.SetLineAlignment(StringAlignmentCenter);
      canvas.DrawString(L"Close", -1, &font, button, &centered, &black);
    } else {
      canvas.DrawString(state_ == State::kDone ? L"Ready. Opening the browser" : L"Installing Serpents Browser", -1, &font,
                        RectF(0, 232, static_cast<REAL>(kWidth), 24), &centered, &muted);
      DrawLine(canvas);
    }
    const Pen border{Color(kBorder), 1};
    canvas.DrawRectangle(&border, 0.5f, 0.5f, kWidth - 1.0f, kHeight - 1.0f);
  }

  // The same thin line that marks the selected tab in the browser. It slides
  // back and forth, because the setup does not tell how far it is.
  void DrawLine(Gdiplus::Graphics& canvas) const {
    constexpr float kLeft = 110, kTop = 274, kLength = kWidth - 2 * kLeft, kPart = 80;
    const Gdiplus::SolidBrush track{Gdiplus::Color(kBorder)};
    const Gdiplus::SolidBrush line{Gdiplus::Color(kText)};
    canvas.FillRectangle(&track, kLeft, kTop, kLength, 2.0f);
    if (state_ == State::kDone) {
      canvas.FillRectangle(&line, kLeft, kTop, kLength, 2.0f);
      return;
    }
    const float turn = static_cast<float>((GetTickCount64() - started_) % 2400) / 1200;
    const float way = turn < 1 ? turn : 2 - turn;
    const float eased = way * way * (3 - 2 * way);
    canvas.FillRectangle(&line, kLeft + (kLength - kPart) * eased, kTop, kPart, 2.0f);
  }

  std::wstring Problem() const {
    switch (result_) {
      case kDamaged:
        return L"This installer is damaged. Download it again.";
      case kNoTemporaryFolder:
      case kCannotUnpack:
        return L"The files could not be unpacked. Check that there is at least 1 GB of free space.";
      case 4:
        return L"A newer version of Serpents Browser is already installed.";
      default:
        return L"Serpents Browser could not be installed. Restart the computer and try again. (Error " + std::to_wstring(result_) + L")";
    }
  }

  HWND window_ = nullptr;
  float scale_ = 1;
  State state_ = State::kInstalling;
  DWORD result_ = 0;
  ULONGLONG started_ = 0;
  std::unique_ptr<Gdiplus::Image> picture_;
};

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR arguments, int) {
  // Two installations at the same time would get in each other's way.
  const Handle single(CreateMutexW(nullptr, TRUE, L"SerpentsBrowserSetup"));
  if (GetLastError() == ERROR_ALREADY_EXISTS) {
    return 0;
  }
  if (wcsstr(arguments, L"/silent")) {
    const DWORD code = Install();
    return IsSuccess(code) ? 0 : static_cast<int>(code);
  }

  ULONG_PTR gdiplus = 0;
  const Gdiplus::GdiplusStartupInput options;
  Gdiplus::GdiplusStartup(&gdiplus, &options, nullptr);
  DWORD result = kCannotStart;
  {
    SetupWindow window;
    if (window.Create(instance)) {
      MSG message;
      while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
      }
      result = window.result();
    }
  }
  Gdiplus::GdiplusShutdown(gdiplus);
  return IsSuccess(result) ? 0 : static_cast<int>(result);
}
