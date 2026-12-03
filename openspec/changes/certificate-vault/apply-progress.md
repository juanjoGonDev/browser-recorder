# Apply progress: certificate-vault

## Batch A: Phase 0 and Phase 1 (done)

Tasks 0.1-0.4 and 1.1-1.5 are ticked in `tasks.md`.

### Spike outcome (0.1, Open Question 1)

Probed on Node 22.23.1 with OpenSSL 3.6.2 fixtures. The documented route
`tls.createSecureContext` + `new tls.TLSSocket(new net.Socket(), { isServer: true, secureContext }).getCertificate().raw`
returns the client leaf (not the CA) with no handshake, for the modern p12 and,
with `--openssl-legacy-provider`, for the legacy p12. `X509Certificate` exposes
`validFromDate`, `validToDate` and `fingerprint256`. The legacy p12 without the
flag fails with `ERR_CRYPTO_UNSUPPORTED_OPERATION` ("Unsupported PKCS12 PFX
data"), which the inspector maps to `unsupported`. Decision: use the documented
route; the `context.getCertificate()` fallback is not needed. Recorded in
design Decision 6 and Open Questions; pinned by
`tests/integration/certificate-vault/leaf-route.test.ts`.

### Deviations and notes

- `NewRecordingRequest & { browser; certificate? }`: the design contract lists
  `certificate: CertificateAssignment | null`; it is optional (`certificate?:
  ... | null`) so existing callers and "existing new-recording tests untouched"
  (10.8) keep compiling. Absent and `null` both mean no certificate.
- To keep the tree compiling with a required `AppServices.certificates`, a
  placeholder `src/composition/certificate-app-services.ts`
  (`unavailableCertificateServices`) was added and wired in
  `create-app-services.ts`. Phase 11.2 replaces it with the real services.
- `ReplayLaunchDeps.certificates` is optional for now (a new
  `ClientCertificateSource` port in `src/replay/application/ports/`); 7.3 may
  make it required.
- 0.4: `knip.json` already ignores `tests/fixtures/**`, and the dependency rules
  are generic per feature folder, so no config edits are needed.
- `tests/unit/shared/browser-contracts.test.ts` pinned the old `recording.start`
  parameter type; updated for the intended contract change.
