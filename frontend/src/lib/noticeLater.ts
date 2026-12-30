/** "Not now" on the personal-data notice lasts until this browser tab is closed. The key is named in the privacy notice. */
const KEY = "vsh_notice_later";

export function noticePostponed(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function postponeNotice(): void {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // storage refused: the notice is shown again on the next page load
  }
}
