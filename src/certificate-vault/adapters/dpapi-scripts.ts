/** Fixed entropy: another app's DPAPI blob for this user cannot be replayed here. */
export const DPAPI_ENTROPY = 'browser-recorder/certificate-vault/dpapi/v1';

const PRELUDE = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$entropy = [System.Text.Encoding]::UTF8.GetBytes('${DPAPI_ENTROPY}')
$text = [Console]::In.ReadToEnd().Trim()
$bytes = [Convert]::FromBase64String($text)
`;

const FINISH = `[Console]::Out.Write([Convert]::ToBase64String($result))
`;

/** stdin: the key (base64). stdout: the DPAPI blob (base64). */
export const PROTECT_SCRIPT = `${PRELUDE}$result = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
${FINISH}`;

/** stdin: the DPAPI blob (base64). stdout: the key (base64). */
export const UNPROTECT_SCRIPT = `${PRELUDE}$result = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
${FINISH}`;

/** `-EncodedCommand` takes base64 of UTF-16LE text. */
export function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}
