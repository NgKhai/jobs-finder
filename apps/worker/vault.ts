import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
// Windows DPAPI CurrentUser. Never pass the secret as a command argument.
export function protect(value: string, decrypt = false) {
  const script =
    'Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (decrypt ? 'Unprotect' : 'Protect') +
    '($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))';
  const data = execFileSync(
    join(process.env.SystemRoot!, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      input: decrypt ? value : Buffer.from(value).toString('base64'),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  ).trim();
  if (!data) throw Error('Credential unavailable');
  return decrypt ? Buffer.from(data, 'base64').toString() : data;
}
