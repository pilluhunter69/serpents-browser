#include <windows.h>
#include <cwchar>
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR arguments, int) {
  wchar_t code[16] = L"0"; GetEnvironmentVariableW(L"FAKE_CODE", code, 16);
  wchar_t folder[MAX_PATH]; GetModuleFileNameW(nullptr, folder, MAX_PATH); *wcsrchr(folder, L'\\') = 0;
  const bool archive = GetFileAttributesW((std::wcscat(folder, L"\\chrome.packed.7z"))) != INVALID_FILE_ATTRIBUTES;
  HANDLE log = CreateFileW(L"C:\\Users\\Public\\setup.log", FILE_APPEND_DATA, 0, nullptr, OPEN_ALWAYS, 0, nullptr);
  char text[2000]; const int n = wsprintfA(text, "arguments: %S  archive next to it: %d\r\n", arguments, archive); DWORD w; WriteFile(log, text, n, &w, nullptr);
  Sleep(4000); return _wtoi(code);
}
