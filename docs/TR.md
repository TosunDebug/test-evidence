# TestEvidence — Türkçe rehber

Git çıktısı geçerli UTF-8 olmalıdır. Geçersiz dosya adı baytlarında eksik kaynak bağı üretilmez, `UNSUPPORTED_GIT_ENCODING` hatası verilir.

Markdown raporu, eksik testlerin görülebilmesi için her gereksinim altında ilgili test kimliğini ve gözlenen durumunu gösterir.

[![CI](https://github.com/TosunDebug/test-evidence/actions/workflows/ci.yml/badge.svg)](https://github.com/TosunDebug/test-evidence/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](../LICENSE)

Başarılı bir test sonucunun artık önünüzdeki koda ait olmadığını yakalayın. [İlk kanıt](#kurulum-ve-ilk-kanıt) kaydından sonra kaynakta tek bir değişiklik yeter (çıktı kısaltıldı):

```text
# Test geçti ve kaydedildi. Ardından takip edilen bir dosya değişti.
$ npx --no-install test-evidence verify ../evidence/unit-001
{
  "status": "not_accepted",
  ...
  "issues": [
    "STALE_WORKTREE"
  ],
  "counts": {
    "passed": 1,
  ...
```

TestEvidence, güvenilir bir test komutunun çalışmasını, JUnit/TAP sonucunu ve çalıştırma çevresinde gözlenen Git çalışma ağacını kaydeder. Eski SHA, değişen kaynak, eksik test, atlama ve içe aktarılmış raporları ayrı gösterir. Yazılımın hatasız olduğunu kanıtlamaz; hash kayıtları imza değildir ve aynı kişi manifesti de değiştirirse kötü niyetli sahteciliği önlemez.

## Kurulum ve ilk kanıt

Node.js 22 veya 24, Git ve en az bir commit içeren depo gerekir.

[npm paketini](https://www.npmjs.com/package/@tosundebug/test-evidence) kurun. Her `npx` çağrısında `--no-install` kullanın. Yerel çalıştırılabilir dosya eksikse ilgisiz bir npm paketi çalıştırılmaz.

```sh
npm install --save-dev @tosundebug/test-evidence
node -e "const fs = require('node:fs'); fs.copyFileSync('node_modules/@tosundebug/test-evidence/examples/demo.test.js', 'test-evidence-demo.mjs', fs.constants.COPYFILE_EXCL)"
```

`node_modules/` klasörünü `.gitignore` içinde tutun.

Depoya aşağıdaki `evidence.config.json` dosyasını ekleyin. İkinci komut, paketteki demo testini depoya kopyalar ve mevcut dosyanın üzerine yazmaz.

```json
{
  "version": 1,
  "commands": {
    "unit": {
      "executable": "node",
      "args": ["--test", "--test-reporter=tap", "test-evidence-demo.mjs"],
      "format": "tap",
      "timeoutMs": 60000
    }
  },
  "requirements": [
    { "id": "DEMO-1", "command": "unit", "tests": ["tap:an example assertion is observed"] }
  ]
}
```

```sh
npx --no-install test-evidence run unit --config evidence.config.json --out ../evidence/unit-001 --allow-run
npx --no-install test-evidence verify ../evidence/unit-001
npx --no-install test-evidence report ../evidence/unit-001 --format markdown
```

Doğrulama `accepted` sonucunu ve geçen bir demo testini göstermelidir. Kendi projenizin sonuçlarını kaydetmek için demo yolunu test dosyanızla değiştirin ve gereksinimi `results.json` içindeki test kimliğinize göre güncelleyin.

Her çalıştırmada yeni çıktı klasörü kullanılır; mevcut klasör ezilmez. Kanıt klasörü kaynak deponun dışında olmalıdır. Komut stdout üzerinden tam TAP veya JUnit üretmelidir. Normal tanıları stderr'e yazdırın. Yalnız çıkış kodu sıfır olması kabul için yeterli değildir.

`--allow-run` açık çalıştırma iznidir. Yapılandırmadaki yürütülebilir ve argümanlar ayrı değerlendirilir; shell metni çalıştırılmaz. `node`, mevcut Node yürütülebilirini kullanır; diğer programlar mutlak yolla belirtilir. Windows `.cmd`/`.bat` dosyası yerine Node ve ilgili JavaScript dosyasını kullanın.

## Kabul ve eksik kanıt

| Durum | Varsayılan sonuç |
| --- | --- |
| Komut tamamlandı, çıkış sıfır, rapor geçti, kaynak aynı | `accepted` |
| Test/komut başarısız, rapor bozuk, hiç test yok | `not_accepted` |
| Timeout, iptal veya çıktı sınırı | `not_accepted` |
| Skip, TODO, çalıştırılmamış veya eksik gerekli test | `not_accepted` |
| Güncel HEAD veya dosya içeriği değişmiş | `not_accepted` |
| Çalıştırması gözlenmemiş içe aktarılmış rapor | `not_accepted` |

`accepted`, seçilen kanıt politikasının geçmesidir; kapsama oranı, doğruluk, canlıya çıkış veya insan incelemesi onayı değildir. `--allow-skipped` atlamaları açıkça kabul edebilir; TODO/not-run ve karşılanmamış gereksinimleri geçirmez. `--allow-imported` içe aktarılmış raporu değerlendirmeye izin verir; `origin: imported` ve yalnız import anında gözlenen kaynak etiketi korunur.

## Gereksinimler, import ve red/green

`results.json` içindeki kesin test kimliklerini `requirements` listesinde eşleyin:

```json
{ "id": "REQ-1", "command": "unit", "tests": ["tap:mevcut kaydı korur"] }
```

TAP kimliği tam yaprak test adıdır. JUnit kimliği `junit:` ve suite adları/classname/testcase adını içeren JSON dizisidir. Farklı suite'ler ayrıdır; yinelenen aynı kimlik belirsiz sayılır. Bir test yoksa `not_run` yazılır. Kod kapsamı veya gereksinim ilişkisi adlardan tahmin edilmez. `verify --config FILE`, başka komutlarda kalmış gereksinimler dahil verilen haritayı değerlendirir; bu seçenek yoksa çalıştırılan komutun kaydedilmiş gereksinimleri kullanılır.

```sh
npx --no-install test-evidence import --input results.xml --format junit --out ../evidence/import-001
npx --no-install test-evidence compare ../evidence/red-001 ../evidence/green-001 --test 'tap:mevcut kaydı korur' --reason 'Özgün assertion kayıp kaydı reddetti; düzeltilen kaynak kaydı koruyor.'
```

Import komut çalıştırmaz. Ham XML/TAP bellekte özetlenir; yalnız temizlenmiş normalize sonuç saklanır. Import işleminin başarılı bitmesi, test çalıştırmasının doğrulandığı anlamına gelmez.

Red/green karşılaştırması aynı komut ve runtime, farklı kaynak snapshot'ları, sabit kaynakla tamamlanan gerçek çalıştırmalar, red tarafında başarısız test ve sıfır olmayan çıkış, green tarafında geçen test ve sıfır çıkış ister. Hata nedeninin açıklaması kullanıcı beyanıdır; aracın kök nedeni saptadığı anlamına gelmez. Imported kayıtlar uygun değildir.

## Sınırlar ve gizlilik

Fingerprint, tracked ve ignore edilmemiş untracked normal dosyaları, silinen tracked dosyaları, base/head SHA, HEAD tree ve dosya boyutlarını bağlar. Dirty ağaç ayrıca etiketlenir. Ignore edilmiş dosyalar, `node_modules`, dış servisler ve kaydedilmemiş ortam değişkenleri bağın dışındadır. Kaynak symlink ve submodule desteği ilk sürümde yoktur. Runtime kaydı Node sürümü, platform ve mimaridir; tüm makinenin kopyası değildir.

Rapor 2 MiB, vaka 10.000, test kimliği 4.096 karakter, toplam normalize vaka verisi 2 MiB, XML derinliği 64, kaynak dosya sayısı 50.000, tek/toplam kaynak boyutu 32/128 MiB ile sınırlıdır. Komut varsayılanı 60 saniye; yapılandırma aralığı 100 ms–300 saniyedir. Toplam stdout/stderr varsayılanı 1 MiB, yapılandırma aralığı 1 KiB–2 MiB'dir. DOCTYPE reddedilir; dış entity indirilmez. JUnit failure/error/skipped elemanları doğrudan testcase içinde olmalıdır. Vakalar suite içinde veya Node JUnit reporter çıktısındaki gibi kök testsuites altında doğrudan bulunabilir. Her testsuite/testsuites üzerinde belirtilen tests, failures, errors, skipped ve disabled toplamları altındaki gerçek vaka sonuçlarıyla eşleşmelidir; disabled çalıştırılmamış vakaları sayar. Toplamların belirtilmesi zorunlu değildir. İç içe toplamlar her yaprak vakayı bir kez sayar. Belirsiz/bozuk veri düzeltilmiş gibi sunulmaz. TAP plan hatası, bailout ve tekrar eden kimlik geçmez.

Testcase üzerinde açıkça belirtilmiş durum ile sonuç elemanı çelişirse sonuç bilinmiyor olur. Skipped elemanı çalıştırılmamış veya desteklenmeyen durumu kabul edilebilir atlamaya çeviremez.

CLI işlem hataları hata kodunu korur; ham dosya sistemi veya alt süreç tanısı yerine sabit açıklama verir. Denetimli kullanım hataları uygulanabilir yönlendirmelerini korur.

Yalnız güvenilir kod çalıştırın. Argüman listesi, izin bayrağı ve azaltılmış ortam **işletim sistemi sandbox'ı değildir**; çocuk süreç kullanıcıyla aynı dosya/ağ yetkisine sahiptir. Güvenilmeyen depoyu önce ayrı sandbox veya hesapta çalıştırın. Çocuğa yalnız PATH, temp, locale, sistem-konumu gibi sınırlı değişkenler ve `CI=true`, `NO_COLOR=1` geçer. Genel ortam değişkenleri ve kimlik bilgileri devralınmaz. CLI, çocuğa iletilen ortamı özelleştirmeyi desteklemez.

Timeout/iptal/çıktı taşmasında POSIX süreç grubuna veya Windows task ağacına sonlandırma istenir; doğrudan çocuk kapanışının gözlenmesi kaydedilir. Kasıtlı ayrılmış torun süreçlerin tamamı için temizlik garantisi yoktur.

Log ve normalize metinler yaygın parola/token/authorization/URL kimlik bilgisi biçimleri için sezgisel temizlenir. Bu genel kişisel veri veya sır saptama garantisi değildir. Gerçek sırları argüman, test adı veya rapora koymayın; paylaşmadan önce bütün artifaktları inceleyin. Telemetri, yükleme ve hosted hizmet yoktur.

Çalıştırma dört dosya (`evidence.json`, `results.json`, `stdout.txt`, `stderr.txt`), import iki JSON üretir. Hash ve boyut kontrolü kanıtın kendi kaydına göre değişimini bulur. Çıkış kodları: 0 işlem/politika başarısı; 1 kabul edilmeyen kanıt/uygun olmayan karşılaştırma; 2 kullanım, yapılandırma, Git/dosya/bütünlük hatası; 130 kaydedilmiş iptal.

## Geliştirme ve gerçek doğrulama

```sh
npm ci --ignore-scripts
npm run check
npm test
node src/cli.js run demo --config examples/evidence.config.json --out ../demo-evidence-001 --allow-run
```

Örnek committed checkout'ta çalışır. Testler izole sentetik depolar kullanır. CI Windows/Linux ve Node 22/24 için tanımlıdır; tanımın bulunması koşuların gerçekten geçtiğini göstermez. Gerçek sürüm kayıtları çalıştırılan ve çalıştırılmayan matrisleri ayırır.

Uygulama ve incelemede yapay zekâ desteği kullanılmıştır. Bağımsız ajan incelemesi insan onayı değildir.

GitHub Action sarmalayıcısı mevcut kaydı salt okunur izinlerle doğrular; çalıştırılacak gömülü komutu yürütmez. İncelenmiş tam kaynak SHA ile sabitleyin. Marketplace yayını ve hosted sarmalayıcı testi ayrı yayın kontrolleridir. [Action rehberi](ACTION.md).

## Ücretli tamamlayıcı

[Evidence Desk](https://tools.webboss.com.tr/tr/tools/evidence-desk) bu projeden ayrı, ücretli bir üründür. Değişiklikten önceki ve sonraki JUnit XML’i karşılaştır. Silinen testi, azalan assertion’ı, yeni atlamayı gör; komut satırından derlemeyi durdur. Satış henüz açılmadı. Bu depo ücretsiz ve MIT lisanslı kalır.
