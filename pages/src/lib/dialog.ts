/** Opens a page of the browser in a small window in front of the current one. */
export async function openDialog(url: string, width: number, height: number): Promise<void> {
  const { left = 0, top = 0, width: outer = width, height: outerHeight = height } = await chrome.windows.getLastFocused()
  await chrome.windows.create({
    url,
    type: 'popup',
    focused: true,
    incognito: chrome.extension.inIncognitoContext,
    width,
    height,
    left: Math.round(left + Math.max(0, outer - width) / 2),
    top: Math.round(top + Math.max(0, outerHeight - height) / 3)
  })
}
