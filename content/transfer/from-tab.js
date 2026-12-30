import { requestDestination } from '../utils/site-access.js';

// Chrome can close the action popup as soon as a native permission prompt
// takes focus. Keep the operation and its source identity in the worker.
export async function transferFromTab(request, performTransfer) {
  const { tabs, storage } = globalThis.chrome;
  const { targetPlatform, source, options, title } = request;
  if (
    request.promptInWorker &&
    !(await requestDestination(targetPlatform, request.allDestinations))
  ) {
    throw new Error('Allow destination access to transfer this chat.');
  }
  const tab = await tabs.get(source.id);
  if (tab.url !== source.url || tab.windowId !== source.windowId || tab.pendingUrl) {
    throw new Error('The source page changed. Start the transfer again.');
  }
  const frame = source.documentId
    ? { documentId: source.documentId }
    : Number.isInteger(source.frameId)
      ? { frameId: source.frameId }
      : undefined;
  const response = await tabs.sendMessage(
    source.id,
    {
      action: 'GET_CONTINUATION_PAYLOAD',
      includeImages: options.includeImages,
      parserMode: options.parserMode,
      articleEngine: options.articleEngine,
    },
    frame,
  );
  if (!response?.success || !response.payload) throw new Error(response?.error || 'No content');
  await storage.sync.set({ lastTransferTarget: targetPlatform }).catch(() => {});
  const settings = await storage.sync
    .get(['transferAutoSend', 'transferCopyToClipboard'])
    .catch(() => ({}));
  if (settings.transferCopyToClipboard) {
    const copied = await tabs
      .sendMessage(source.id, { action: 'COPY_TO_CLIPBOARD', text: response.payload }, frame)
      .then((result) => result?.success === true)
      .catch(() => false);
    if (!copied) console.warn('Clipboard copy failed during transfer.');
  }
  return performTransfer(
    targetPlatform,
    response.payload,
    title || 'AI Conversation',
    settings.transferAutoSend !== false,
  );
}
