# Changelog

## 0.2.1

- Reject Git output that is not valid UTF-8 instead of replacing path bytes and potentially misidentifying a source file as deleted. Valid UTF-8 names, including a leading byte-order character, are preserved.

### Türkçe

- Geçersiz UTF-8 içeren Git çıktısı reddedilir. Yol baytları değiştirilerek kaynak dosyanın yanlışlıkla silinmiş sayılması önlenir. Başında bayt sırası karakteri bulunanlar dahil geçerli UTF-8 adlar korunur.

## 0.2.0

- Show exact test identities and their statuses for each requirement in Markdown reports.
- Reject malformed JUnit durations and durations that overflow when converted to milliseconds.

### Türkçe

- Markdown raporlarında her gereksinimin tam test kimlikleri ve durumları gösterilir.
- Hatalı JUnit süreleri ve milisaniyeye çevrilirken taşan süreler reddedilir.

## 0.1.1

- Install from npm and run the bundled demo in the English and Turkish quickstarts.
- Link to the source documentation from the npm README.
- Read the version shown by the CLI and recorded in evidence from the package metadata.

### Türkçe

- İngilizce ve Türkçe başlangıç kılavuzlarından npm ile kurulum yapın ve paketteki demo testini çalıştırın.
- npm README'sinden kaynak deponun belgelerine ulaşın.
- CLI ve kanıt dosyasındaki sürüm bilgisi paket üst verisinden okunur.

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
