const HOMEBASE = "http://localhost:5173/";
const NEW_TAB = "chrome://newtab/";

// A new window starts as a single blank new-tab page. Redirect that one;
// leave Cmd+T tabs, links opened in a new window, and dragged-out tabs alone.
chrome.tabs.onCreated.addListener(async (tab) => {
  const url = tab.pendingUrl || tab.url;
  if (url !== NEW_TAB) return;
  const win = await chrome.windows.get(tab.windowId);
  if (win.type !== "normal") return;
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  if (tabs.length === 1) chrome.tabs.update(tab.id, { url: HOMEBASE });
});
