import { clipboard, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SidecarApi } from '../shared/types';
import { SidecarStoreService } from './sidecarStore';
import { snapshotDefaultFilename } from './snapshotBuilder';

export function registerIpcHandlers(service: SidecarStoreService) {
  ipcMain.handle('sidecar:select-folder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('packs:get-all', () => service.getPacks());
  ipcMain.handle('packs:set-active', (_event, packId: string | null) => service.setActivePack(packId));
  ipcMain.handle('app:set-typing-state', (_event, isTyping: boolean) => service.setTypingInSidecarInput(isTyping));
  ipcMain.handle('packs:open-repo', (_event, rootPath: string) => service.openRepo(rootPath));
  ipcMain.handle('packs:open-existing-store', (_event, storePath: string) => service.openExistingStore(storePath));
  ipcMain.handle('packs:create', (_event, input: Parameters<SidecarApi['packs']['create']>[0]) => service.createPack(input));
  ipcMain.handle('packs:get-detail', (_event, packId: string) => service.getPackDetail(packId));
  ipcMain.handle('packs:update', (_event, input: Parameters<SidecarApi['packs']['update']>[0]) => service.updatePack(input));
  ipcMain.handle('packs:rescan', (_event, packId: string) => service.rescanPack(packId));
  ipcMain.handle('packs:change-store-path', (_event, packId: string, newStorePath: string) =>
    service.changeStorePath(packId, newStorePath)
  );
  ipcMain.handle('packs:rebuild-cache', (_event, packId: string) => service.rebuildCache(packId));

  ipcMain.handle('store:get-status', (_event, packId: string) => service.getStoreStatus(packId));
  ipcMain.handle('store:get-health', (_event, packId: string) => service.getStoreHealth(packId));
  ipcMain.handle('store:open-folder', (_event, packId: string) => service.openStoreFolder(packId));

  ipcMain.handle('intents:create', (_event, input: Parameters<SidecarApi['intents']['create']>[0]) =>
    service.createIntent(input)
  );
  ipcMain.handle('intents:mark-done', (_event, input: Parameters<SidecarApi['intents']['markDone']>[0]) =>
    service.markIntentDone(input)
  );

  ipcMain.handle('prompts:capture', (_event, input: Parameters<SidecarApi['prompts']['capture']>[0]) =>
    service.capturePrompt(input)
  );
  ipcMain.handle('prompts:extract-candidates', (_event, content: string) => service.extractCandidates(content));
  ipcMain.handle('prompts:promote-candidates', (_event, input: Parameters<SidecarApi['prompts']['promoteCandidates']>[0]) =>
    service.promoteCandidates(input)
  );

  ipcMain.handle('outputs:capture', (_event, packId: string, input: Parameters<SidecarApi['outputs']['capture']>[1]) =>
    service.captureOutput(packId, input)
  );
  ipcMain.handle('outputs:list', (_event, packId: string, filters: Parameters<SidecarApi['outputs']['list']>[1]) =>
    service.listOutputs(packId, filters)
  );
  ipcMain.handle('outputs:get', (_event, packId: string, outputId: string) => service.getOutput(packId, outputId));

  ipcMain.handle('work:create', (_event, packId: string, payload: Parameters<SidecarApi['work']['create']>[1]) =>
    service.createWorkItem(packId, payload)
  );
  ipcMain.handle('work:list', (_event, packId: string) => service.listWorkItems(packId));
  ipcMain.handle(
    'work:change-status',
    (_event, packId: string, input: Parameters<SidecarApi['work']['changeStatus']>[1]) =>
      service.changeWorkStatus(packId, input)
  );
  ipcMain.handle(
    'work:attach-links',
    (_event, packId: string, input: Parameters<SidecarApi['work']['attachLinks']>[1]) =>
      service.attachWorkItemLinks(packId, input)
  );

  ipcMain.handle('pinned-files:add', (_event, input: Parameters<SidecarApi['pinnedFiles']['add']>[0]) =>
    service.addPinnedFile(input)
  );

  ipcMain.handle('brief:generate', (_event, options: Parameters<SidecarApi['brief']['generate']>[0]) =>
    service.getBrief(options.packId, options.anchorFilter)
  );
  ipcMain.handle('quick-brief:preview', (_event, packId: string, options?: Parameters<SidecarApi['quickBrief']['preview']>[1]) => {
    const brief = service.getQuickBrief(packId);
    if (!options) return brief;
    return brief;
  });
  ipcMain.handle('quick-brief:copy', (_event, packId: string) => {
    const brief = service.getQuickBrief(packId);
    clipboard.writeText(brief);
    return true;
  });

  ipcMain.handle('context-file:get-settings', (_event, packId: string) => service.getContextFileSettings(packId));
  ipcMain.handle('context-file:set-settings', (_event, packId: string, input: { path?: string; autogenerate?: boolean }) =>
    service.setContextFileSettings(packId, input)
  );
  ipcMain.handle('context-file:write', (_event, packId: string) => service.writeContextFile(packId));
  ipcMain.handle('context-file:open', (_event, packId: string) => service.openContextFile(packId));
  ipcMain.handle('context-file:choose-path', async (_event, packId: string) => {
    const current = service.getContextFileSettings(packId);
    const result = await dialog.showSaveDialog({
      title: 'Choose sidecar.md location',
      defaultPath: current.path,
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (result.canceled || !result.filePath) return null;
    return path.resolve(result.filePath);
  });

  ipcMain.handle('timeline:list', (_event, packId: string, filters: Parameters<SidecarApi['timeline']['list']>[1]) =>
    service.timelineList(packId, filters)
  );
  ipcMain.handle('timeline:get-item', (_event, packId: string, itemId: string) => service.timelineGetItem(packId, itemId));
  ipcMain.handle('timeline:remove-item', (_event, packId: string, itemId: string) =>
    service.removeTimelineItem(packId, itemId)
  );

  ipcMain.handle('threads:list', (_event, packId: string) => service.threadsList(packId));

  ipcMain.handle('summaries:generate', (_event, packId: string, input: Parameters<SidecarApi['summaries']['generate']>[1]) =>
    service.generateSummary(packId, input)
  );
  ipcMain.handle('summaries:save', (_event, packId: string, input: Parameters<SidecarApi['summaries']['save']>[1]) =>
    service.saveSummary(packId, input)
  );

  ipcMain.handle('snapshot:get', (_event, packId: string) => service.getSnapshot(packId));
  ipcMain.handle('snapshot:markdown', (_event, packId: string) => service.getSnapshotMarkdown(packId));
  ipcMain.handle('snapshot:save-markdown', async (_event, packId: string, candidatePath?: string) => {
    const markdown = service.getSnapshotMarkdown(packId);
    let filePath = candidatePath ? path.resolve(candidatePath) : null;

    if (!filePath) {
      const storePath = service.getPackStorePath(packId);
      const result = await dialog.showSaveDialog({
        title: 'Save Snapshot',
        defaultPath: path.join(storePath, snapshotDefaultFilename()),
        filters: [{ name: 'Markdown', extensions: ['md'] }]
      });
      if (result.canceled || !result.filePath) return null;
      filePath = path.resolve(result.filePath);
    }

    if (fs.existsSync(filePath)) {
      const overwrite = await dialog.showMessageBox({
        type: 'warning',
        buttons: ['Cancel', 'Overwrite'],
        defaultId: 0,
        cancelId: 0,
        title: 'File already exists',
        message: `${path.basename(filePath)} already exists.`,
        detail: 'Choose Overwrite to replace the file, or Cancel to pick another location.'
      });
      if (overwrite.response !== 1) return null;
    }

    fs.writeFileSync(filePath, markdown, 'utf8');
    return filePath;
  });

  ipcMain.handle('ignore:preview', (_event, packId: string, candidatePath: string) =>
    service.previewIgnore(packId, candidatePath)
  );

  ipcMain.handle('clipboard:copy-text', (_event, text: string) => {
    clipboard.writeText(text);
  });
  ipcMain.handle('clipboard:capture', () => {
    const text = clipboard.readText();
    if (!text.trim()) return { error: 'Clipboard is empty or not text' };
    return service.captureClipboardToActivePack(text);
  });
  ipcMain.handle('clipboard:undo-last-capture', (_event, packId: string, targetEventId: string) =>
    service.undoClipboardCapture(packId, targetEventId)
  );
  ipcMain.handle(
    'clipboard:reclassify-capture',
    (_event, packId: string, targetEventId: string, newType: 'prompt' | 'output') =>
      service.reclassifyClipboardCapture(packId, targetEventId, newType)
  );

  ipcMain.handle('export:save-brief-markdown', async (_event, markdown: string, suggestedName: string) => {
    const result = await dialog.showSaveDialog({
      title: 'Export Markdown',
      defaultPath: `${suggestedName || 'sidecar-export'}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });

    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(path.resolve(result.filePath), markdown, 'utf8');
    return result.filePath;
  });
}
