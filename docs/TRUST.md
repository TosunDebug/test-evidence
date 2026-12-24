# Trust and evidence boundaries

The expected operator owns a trusted source repository and wants a transparent execution record. The process runner is not safe for arbitrary third-party repositories. It does not provide an operating-system sandbox, network isolation, a signed attestation, or a complete machine snapshot.

The verifier detects accidental artifact changes relative to the supplied manifest, stale Git/working-tree state, malformed report structures, missing explicit test identities and unsupported result states. A person able to edit the manifest and artifacts can replace both. Use an established external signing/attestation system when you need provenance from another trust domain; this product does not implement one.

Test names and requirement mappings are asserted data. A passing mapped test does not prove the requirement is well designed or actually covered. Red/green records compare observed statuses; the explanatory cause is explicitly user supplied.

Imported reports have no observed test execution. Their source snapshot is the repository at import time only. They retain that origin even under an explicit allow-imported policy.

Source binding excludes ignored files and installed dependency contents. An ignored runtime/configuration file can change behavior without changing this fingerprint. Record such inputs in source control or use separate established provenance controls. Dirty trees are allowed but marked, and bound to observed bytes.

Output limits and parser limits bound ordinary use. They are not a claim of resistance to every adversarial workload. The source budget is 128 MiB, report budget 2 MiB and case budget 10,000. No source, report or artifact is sent to a service.

Log redaction matches common patterns, not every possible secret or personal data representation. Credential-like text may also be removed from a legitimate test identity. A resulting identity collision is unknown, not a pass. Users must inspect artifacts before sharing.

Concurrency is cooperative: source is observed immediately before and after the command. A change followed by an exact restoration between snapshots is not detected. Snapshot reads are not atomic filesystem snapshots. Keep the source checkout dedicated to the run.
