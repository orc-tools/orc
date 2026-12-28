import { GEAR_ICON } from './core.js';
import { GITHUB_MARK_SVG } from './pr-badge.js';
import { COPY_ICON } from './text-stage.js';

const GITHUB_MARK_16 = GITHUB_MARK_SVG.replace('width="1em" height="1em"', 'width="16" height="16"');

export const panelHtml = `    <div id="run-files-bar">
      <button type="button" id="run-files-back" class="diff-tool" aria-label="Back to files" title="Back to files"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
      <div id="run-files-location">
        <span id="run-files-crumb" translate="no"></span>
        <orc-copy-button id="run-files-copy" variant="ghost" size="compact" title="Copy file path" hidden>${COPY_ICON}<span class="sr-only">Copy file path</span></orc-copy-button>
      </div>
      <orc-input id="run-files-search" type="search" size="compact" aria-label="Search files" placeholder="Search files" hidden></orc-input>
      <button type="button" id="run-files-search-toggle" class="diff-tool" aria-label="Search files" title="Search files" aria-controls="run-files-search" aria-expanded="false"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
      <button type="button" id="run-files-preview" class="diff-tool" aria-label="Preview Markdown" title="Preview Markdown" aria-pressed="true" hidden><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
      <button type="button" id="run-files-refresh" class="diff-tool" aria-label="Refresh files" title="Refresh files"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
      <orc-icon-button id="run-files-remote" size="compact" label="Open on GitHub" target="_blank" rel="noopener" hidden>${GITHUB_MARK_16}</orc-icon-button>
      <orc-icon-button size="compact" href="#settings/general/file-actions" label="Configure file actions" data-track="Configure file actions">${GEAR_ICON}</orc-icon-button>
      <orc-select id="run-files-action" size="compact" aria-label="File action" data-track="Choose file action"></orc-select>
      <orc-button id="run-files-open-go" data-track="Run file action" size="compact" disabled title="Run file action">Open</orc-button>
    </div>
    <div id="run-files-body"></div>
`;
