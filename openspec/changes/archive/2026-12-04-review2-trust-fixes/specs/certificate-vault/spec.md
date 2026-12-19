# Delta for certificate-vault

## ADDED Requirements

### Requirement: Reset while the app runs

The store MUST reuse its in-memory master key for a write only while a vault
file exists. When no vault file exists, a write MUST take the key from the
keystore, and create and persist a new one only if the keystore holds none, so
that a vault written after a reset is readable after a restart. The store MUST
NOT create a second key while a vault file still exists.

#### Scenario: Folder and key deleted, then import again without a restart
- GIVEN a vault was read in this session, then its folder and key were deleted
- WHEN a certificate is imported again in the same session
- THEN a new key is stored and a new store over the same files reads that certificate

#### Scenario: Only the vault file deleted
- GIVEN the keystore entry survives the reset
- WHEN a certificate is imported again
- THEN the existing key is reused and no second key is created
