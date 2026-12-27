import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const DATA_DIR = path.join(process.cwd(), 'data');
const KEY_PATH = path.join(DATA_DIR, '.toonflow-secret-key.dpapi');
const PREFIX = 'enc:v1:';
let cachedKey: Buffer | null = null;

function powershellExecutable(): string {
  const systemRoot = process.env.SystemRoot || process.env.SYSTEMROOT;
  if (systemRoot) {
    return path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }
  return 'powershell.exe';
}

function powerShellFailure(result: ReturnType<typeof spawnSync>): string {
  return result.error?.message || String(result.stderr ?? '').trim() || `exit code ${result.status ?? 'unknown'}`;
}

function protectWithWindowsDpapi(plainKey: string): string {
  const script = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $plain=[Console]::In.ReadToEnd().Trim(); $bytes=[Convert]::FromBase64String($plain); $protected=[System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($protected))";
  const result = spawnSync(powershellExecutable(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
    input: plainKey,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error(`Windows DPAPI gagal melindungi kunci rahasia ToonFlow: ${powerShellFailure(result)}`);
  }
  return result.stdout.trim();
}

function unprotectWithWindowsDpapi(protectedKey: string): string {
  const script = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $encoded=[Console]::In.ReadToEnd().Trim(); $protected=[Convert]::FromBase64String($encoded); $plain=[System.Security.Cryptography.ProtectedData]::Unprotect($protected, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($plain))";
  const result = spawnSync(powershellExecutable(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
    input: protectedKey,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error(`Kunci DPAPI ToonFlow tidak dapat dibuka dengan akun Windows ini: ${powerShellFailure(result)}`);
  }
  return result.stdout.trim();
}

function loadKey(): Buffer {
  if (cachedKey) return cachedKey;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(KEY_PATH)) {
    const stored = fs.readFileSync(KEY_PATH, 'utf8').trim();
    const plain = process.platform === 'win32' ? unprotectWithWindowsDpapi(stored) : stored;
    const key = Buffer.from(plain, 'base64');
    if (key.length !== 32) throw new Error('File kunci rahasia ToonFlow tidak valid.');
    cachedKey = key;
    return key;
  }

  const plain = crypto.randomBytes(32).toString('base64');
  const stored = process.platform === 'win32' ? protectWithWindowsDpapi(plain) : plain;
  try {
    fs.writeFileSync(KEY_PATH, stored, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    const existing = fs.readFileSync(KEY_PATH, 'utf8').trim();
    const recovered = process.platform === 'win32' ? unprotectWithWindowsDpapi(existing) : existing;
    cachedKey = Buffer.from(recovered, 'base64');
    if (cachedKey.length !== 32) throw new Error('File kunci rahasia ToonFlow tidak valid.');
    return cachedKey;
  }
  cachedKey = Buffer.from(plain, 'base64');
  return cachedKey;
}

export function encryptSecret(value: string): string {
  if (!value) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', loadKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}${':'}${tag.toString('base64')}${':'}${encrypted.toString('base64')}`;
}

export function decryptSecret(value: string): string {
  if (!value || !value.startsWith(PREFIX)) return value;
  const [ivText, tagText, encryptedText] = value.slice(PREFIX.length).split(':');
  if (!ivText || !tagText || encryptedText === undefined) throw new Error('Format kredensial terenkripsi ToonFlow tidak valid.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', loadKey(), Buffer.from(ivText, 'base64'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(PREFIX);
}
