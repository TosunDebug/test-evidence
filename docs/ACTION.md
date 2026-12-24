# GitHub Action

`action.yml` is a read-only verifier wrapper. It installs this package's locked dependencies without lifecycle scripts, then verifies an existing record against the current source checkout. It does not run commands named in evidence. It does not upload reports or create GitHub Checks, and needs no write token.

Run your trusted test command and produce the evidence in an earlier step. Configure the workflow with `permissions: { contents: read }`. Reference this action by a full reviewed source commit SHA, replacing `REVIEWED_COMMIT_SHA` below with the release's verified commit:

```yaml
- uses: TosunDebug/test-evidence@REVIEWED_COMMIT_SHA
  with:
    evidence: ../evidence/unit-001
    repository: .
```

The placeholder is intentional; do not copy an invented SHA. Use the same checkout and runtime conditions as the recorded execution. A changed checkout is rejected. An imported report is not accepted by this wrapper's default policy.

The wrapper uses Node 24 and bash, available on GitHub's Ubuntu and Windows hosted runners. The source workflow validates the core on Node 22/24 and both systems. A Marketplace listing or execution of the wrapper is a separate release gate; the presence of this file does not claim that either happened.
