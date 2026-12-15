// Saves the export as a real file. Roll20's page catches link clicks, so a
// download link made in the page can end up opened as a blob: tab instead of
// saved; Chrome's own downloads API doesn't go through the page at all.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'lantern-save' || typeof msg.text !== 'string') return false;
  const url = `data:application/json;charset=utf-8,${encodeURIComponent(msg.text)}`;
  chrome.downloads.download({ url, filename: msg.filename, saveAs: false, conflictAction: 'uniquify' })
    .then((id) => reply({ ok: true, id }))
    .catch((err) => reply({ ok: false, error: String(err?.message || err) }));
  return true; // answering later
});
