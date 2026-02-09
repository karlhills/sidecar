import { contextBridge, ipcRenderer } from 'electron';
import type { SidecarApi } from '../shared/types';

const api: SidecarApi = {
  selectFolder: () => ipcRenderer.invoke('sidecar:select-folder'),
  packs: {
    getAll: () => ipcRenderer.invoke('packs:get-all'),
    setActive: (packId) => ipcRenderer.invoke('packs:set-active', packId),
    openRepo: (rootPath) => ipcRenderer.invoke('packs:open-repo', rootPath),
    openExistingStore: (storePath) => ipcRenderer.invoke('packs:open-existing-store', storePath),
    create: (input) => ipcRenderer.invoke('packs:create', input),
    getDetail: (packId) => ipcRenderer.invoke('packs:get-detail', packId),
    update: (input) => ipcRenderer.invoke('packs:update', input),
    rescan: (packId) => ipcRenderer.invoke('packs:rescan', packId),
    changeStorePath: (packId, newStorePath) => ipcRenderer.invoke('packs:change-store-path', packId, newStorePath),
    rebuildCache: (packId) => ipcRenderer.invoke('packs:rebuild-cache', packId)
  },
  store: {
    getStatus: (packId) => ipcRenderer.invoke('store:get-status', packId),
    getHealth: (packId) => ipcRenderer.invoke('store:get-health', packId),
    openFolder: (packId) => ipcRenderer.invoke('store:open-folder', packId)
  },
  intents: {
    create: (input) => ipcRenderer.invoke('intents:create', input),
    markDone: (input) => ipcRenderer.invoke('intents:mark-done', input)
  },
  prompts: {
    capture: (input) => ipcRenderer.invoke('prompts:capture', input),
    extractCandidates: (content) => ipcRenderer.invoke('prompts:extract-candidates', content),
    promoteCandidates: (input) => ipcRenderer.invoke('prompts:promote-candidates', input)
  },
  outputs: {
    capture: (packId, input) => ipcRenderer.invoke('outputs:capture', packId, input),
    list: (packId, filters) => ipcRenderer.invoke('outputs:list', packId, filters),
    get: (packId, outputId) => ipcRenderer.invoke('outputs:get', packId, outputId)
  },
  work: {
    create: (packId, payload) => ipcRenderer.invoke('work:create', packId, payload),
    list: (packId) => ipcRenderer.invoke('work:list', packId),
    changeStatus: (packId, input) => ipcRenderer.invoke('work:change-status', packId, input),
    attachLinks: (packId, input) => ipcRenderer.invoke('work:attach-links', packId, input)
  },
  pinnedFiles: {
    add: (input) => ipcRenderer.invoke('pinned-files:add', input)
  },
  brief: {
    generate: (options) => ipcRenderer.invoke('brief:generate', options)
  },
  quickBrief: {
    copy: (packId) => ipcRenderer.invoke('quick-brief:copy', packId),
    preview: (packId, options) => ipcRenderer.invoke('quick-brief:preview', packId, options)
  },
  timeline: {
    list: (packId, filters) => ipcRenderer.invoke('timeline:list', packId, filters),
    getItem: (packId, itemId) => ipcRenderer.invoke('timeline:get-item', packId, itemId),
    removeItem: (packId, itemId) => ipcRenderer.invoke('timeline:remove-item', packId, itemId)
  },
  threads: {
    list: (packId) => ipcRenderer.invoke('threads:list', packId)
  },
  summaries: {
    generate: (packId, input) => ipcRenderer.invoke('summaries:generate', packId, input),
    save: (packId, input) => ipcRenderer.invoke('summaries:save', packId, input)
  },
  snapshot: {
    get: (packId) => ipcRenderer.invoke('snapshot:get', packId),
    markdown: (packId) => ipcRenderer.invoke('snapshot:markdown', packId),
    saveMarkdown: (packId, path) => ipcRenderer.invoke('snapshot:save-markdown', packId, path)
  },
  ignore: {
    preview: (packId, candidatePath) => ipcRenderer.invoke('ignore:preview', packId, candidatePath)
  },
  clipboard: {
    copyText: (text) => ipcRenderer.invoke('clipboard:copy-text', text),
    capture: () => ipcRenderer.invoke('clipboard:capture'),
    undoLastCapture: (packId, targetEventId) => ipcRenderer.invoke('clipboard:undo-last-capture', packId, targetEventId),
    reclassifyCapture: (packId, targetEventId, newType) =>
      ipcRenderer.invoke('clipboard:reclassify-capture', packId, targetEventId, newType),
    setTypingState: (isTyping) => ipcRenderer.invoke('app:set-typing-state', isTyping)
  },
  events: {
    onClipboardCaptured: (cb) => {
      const listener = (_event: unknown, payload: unknown) => cb(payload as any);
      ipcRenderer.on('clipboard-captured', listener);
      return () => ipcRenderer.removeListener('clipboard-captured', listener);
    }
  },
  export: {
    saveBriefMarkdown: (markdown, suggestedName) => ipcRenderer.invoke('export:save-brief-markdown', markdown, suggestedName)
  },
  contextFile: {
    getSettings: (packId) => ipcRenderer.invoke('context-file:get-settings', packId),
    choosePath: (packId) => ipcRenderer.invoke('context-file:choose-path', packId),
    setSettings: (packId, input) => ipcRenderer.invoke('context-file:set-settings', packId, input),
    write: (packId) => ipcRenderer.invoke('context-file:write', packId),
    open: (packId) => ipcRenderer.invoke('context-file:open', packId)
  }
};

contextBridge.exposeInMainWorld('sidecar', api);
