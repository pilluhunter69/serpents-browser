/** Passes on what the clip button and the editor cannot do on the page. */
import { LOAD_EDITOR, SAVE_CLIP, type Clip } from './recording'

document.addEventListener(LOAD_EDITOR, () => void chrome.runtime.sendMessage({ type: LOAD_EDITOR }))
document.addEventListener(SAVE_CLIP, (event) => void chrome.runtime.sendMessage({ type: SAVE_CLIP, ...(event as CustomEvent<Clip>).detail }))
