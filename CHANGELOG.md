# Changelog

## 0.1.0

- Record exact configured trusted commands with bounded output, reduced inherited environment, timeout and interruption status.
- Bind observed executions to Git base/head and tracked/non-ignored working-tree bytes, including dirty state.
- Normalize bounded JUnit and TAP reports; preserve failure, error, skip, TODO/not-run and unknown results.
- Reject contradictory JUnit suite and aggregate totals and result markers outside their testcase while preserving valid nested reports.
- Keep conflicting JUnit testcase status/result combinations unknown even when skips are explicitly accepted.
- Accept direct root JUnit cases from Node's real reporter and suppress raw CLI filesystem diagnostics.
- Separate imported reports from observed executions, with explicit verification policies.
- Match exact requirement/test identities; verify artifacts and current source; emit JSON and Markdown.
- Compare observed red/green test records without claiming automatic root-cause proof.
