import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { marked } from 'marked';
import type { DriftWarning, PackFact } from '../shared/types';
import type { IgnoreRule } from './sidecarIgnore';
import { shouldIgnorePath } from './sidecarIgnore';

interface ScanOutput {
  facts: PackFact[];
  warnings: DriftWarning[];
  readmePreview: string;
}

const SIGNAL_FILES = [
  'README.md',
  'readme.md',
  'agents.md',
  'AGENTS.md',
  'package.json',
  'composer.json',
  'docker-compose.yml',
  'docker-compose.yaml',
  '.env.example'
];

const nextId = () => `fact_${randomUUID()}`;

function readJson(filePath: string): any | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function summarizeMarkdown(markdown: string): string {
  const tokens = marked.lexer(markdown);
  const text: string[] = [];
  for (const token of tokens) {
    if (token.type === 'heading') text.push(token.text);
    if (token.type === 'paragraph') text.push(token.text);
    if (text.join(' ').length > 700) break;
  }
  return text.join('\n').slice(0, 900).trim();
}

function extractCommandsFromReadme(markdown: string): string[] {
  const matches = markdown.match(/```[\s\S]*?```/g) ?? [];
  const commands: string[] = [];
  for (const block of matches) {
    const body = block.replace(/^```[a-zA-Z0-9_-]*\n?/, '').replace(/```$/, '');
    const lines = body.split(/\r?\n/).map((line) => line.trim());
    for (const line of lines) {
      if (/(npm run|composer install|php spark|docker compose up|pnpm|yarn)/i.test(line) && line.length <= 180) {
        commands.push(line);
      }
    }
  }
  return [...new Set(commands)];
}

function parseDockerComposeServices(raw: string): string[] {
  const lines = raw.split(/\r?\n/);
  const services: string[] = [];
  let inServices = false;
  for (const line of lines) {
    if (/^services:\s*$/.test(line)) {
      inServices = true;
      continue;
    }
    if (!inServices) continue;
    if (/^[a-zA-Z0-9_-]+:\s*$/.test(line.trim()) && line.startsWith('  ')) {
      services.push(line.trim().replace(':', ''));
    }
    if (inServices && !line.startsWith(' ') && line.trim() !== '' && !line.startsWith('#')) {
      break;
    }
  }
  return services;
}

function allowedByIgnore(relativePath: string, ignoreRules: IgnoreRule[], ignoreEnabled: boolean): boolean {
  if (!ignoreEnabled) return true;
  return !shouldIgnorePath(ignoreRules, relativePath).ignored;
}

function makeFact(kind: string, key: string, value: string, source: string): PackFact {
  return { id: nextId(), kind, key, value, source };
}

export function scanRepo(rootPath: string, ignoreRules: IgnoreRule[], ignoreEnabled: boolean): ScanOutput {
  const facts: PackFact[] = [];
  const warnings: DriftWarning[] = [];

  if (!fs.existsSync(rootPath)) {
    warnings.push({ type: 'missing_root', message: 'Pack root path no longer exists.' });
    return { facts, warnings, readmePreview: '' };
  }

  for (const signal of SIGNAL_FILES) {
    const absolute = path.join(rootPath, signal);
    if (!fs.existsSync(absolute)) continue;
    if (!allowedByIgnore(signal, ignoreRules, ignoreEnabled)) continue;
    facts.push(makeFact('signal', signal, 'present', `scan:${signal}`));
  }

  const packagePath = path.join(rootPath, 'package.json');
  if (fs.existsSync(packagePath) && allowedByIgnore('package.json', ignoreRules, ignoreEnabled)) {
    const packageJson = readJson(packagePath);
    facts.push(makeFact('stack', 'runtime', 'Node.js', 'package.json'));
    if (packageJson?.name) facts.push(makeFact('dependency', 'project_name', String(packageJson.name), 'package.json'));
    const scripts = packageJson?.scripts ?? {};
    ['dev', 'build', 'test'].forEach((script) => {
      if (scripts[script]) facts.push(makeFact('command', script, `npm run ${script}`, 'package.json:scripts'));
    });
  }

  const composerPath = path.join(rootPath, 'composer.json');
  if (fs.existsSync(composerPath) && allowedByIgnore('composer.json', ignoreRules, ignoreEnabled)) {
    const composerJson = readJson(composerPath);
    facts.push(makeFact('stack', 'runtime', 'PHP', 'composer.json'));
    if (composerJson?.require?.['codeigniter4/framework']) {
      facts.push(makeFact('stack', 'framework', 'CodeIgniter 4', 'composer.json:require'));
    }
  }

  const dockerComposeFile = ['docker-compose.yml', 'docker-compose.yaml'].find((name) => fs.existsSync(path.join(rootPath, name)));
  if (dockerComposeFile && allowedByIgnore(dockerComposeFile, ignoreRules, ignoreEnabled)) {
    const raw = fs.readFileSync(path.join(rootPath, dockerComposeFile), 'utf8');
    const services = parseDockerComposeServices(raw);
    facts.push(makeFact('signal', 'docker_compose', services.length ? `services: ${services.join(', ')}` : 'present', dockerComposeFile));
  }

  const readmeFile = ['README.md', 'readme.md'].find((name) => fs.existsSync(path.join(rootPath, name)));
  let readmePreview = '';
  if (readmeFile && allowedByIgnore(readmeFile, ignoreRules, ignoreEnabled)) {
    const markdown = fs.readFileSync(path.join(rootPath, readmeFile), 'utf8');
    readmePreview = summarizeMarkdown(markdown);
    if (readmePreview) {
      facts.push(makeFact('file', 'README_summary', readmePreview.slice(0, 400), readmeFile));
    }
    for (const command of extractCommandsFromReadme(markdown)) {
      facts.push(makeFact('command', 'readme_command', command, readmeFile));
    }
  } else {
    warnings.push({ type: 'missing_readme', message: 'README.md is missing from this pack.' });
  }

  return { facts, warnings, readmePreview };
}
