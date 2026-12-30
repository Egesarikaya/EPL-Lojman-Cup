# EPL Lojman CUP · V6

FPL Draft H2H lig analizi ve sanal **Lojman Betting Arena**.

- FPL Draft League ID: **29786**
- Kaynak: https://draft.premierleague.com/api/league/29786/details
- Gerçek para, para yatırma/çekme, kazanılan LC'yi nakde dönüştürme veya maddi ödül **yoktur**.

## V6 — Kesinleşen kupon kuralları

| Kural | Değer |
|---|---|
| Başlangıç bakiyesi | 1.000 LC |
| Gameweek başına sanal destek | +100 LC (hesaba katıldıktan sonraki yeni haftalarda) |
| Kupon hakkı | Gameweek başına **2** |
| Kupondaki maç sayısı | **1'den o haftanın mevcut H2H eşleşme sayısına kadar**; ayrı tek maç/kombine modu yok |
| Minimum kupon | 20 LC |
| Maksimum kupon | 150 LC |
| Artış | 10 LC |
| Haftalık toplam bahis | En fazla **250 LC** |
| Aynı maç | Farklı kuponlarda olabilir, tek kuponda bir kez |
| Oran hesabı | Kupona eklenmiş tüm seçimlerin oranları çarpılır; sunucu kaydederken oranı sabitler |
| Kazanç | Bütün seçimler doğruysa yatırılan LC dahil toplam geri dönüş |
| Kupon kapanışı | Resmî Gameweek deadline'ı (sunucu saatine göre) |
| Ödeme | FPL Draft tüm seçimlerin resmî sonuçlarını `finished=true` gösterdiğinde otomatik hesaplanır |
| Ödeme tavanı | Yok; çok büyük sayıların hesabı BigInt ile yapılır |

Kuponlar kaydedildikten sonra değiştirilemez ve iptal edilemez. Beraberlik `X` olarak görünür. Oranlar FPL Draft'ın resmî bahis oranları **değildir**; daha önceki Fantasy puanlarından eğlence amaçlı hesaplanan olasılık puanlarıdır.

## Kurulum / güncelleme

1. ZIP arşivini **çıkar**. `fpl-mini-league` klasörünün *içindeki* tüm dosya ve klasörleri mevcut GitHub repository köküne yükle; mevcut dosyaları aynı yollarıyla **değiştir**.
2. `netlify.toml` proje kökünde olmalı. Netlify GitHub'a bağlıysa commit sonrasında deploy otomatik gerçekleşir.
3. `Netlify → Project configuration → Environment variables` bölümünde şu iki değerin var olduğunu kontrol et:
   - `LOJMAN_BET_INVITE`: yalnız ligdekilerle paylaşacağın davet kodu.
   - `LOJMAN_BET_SECRET`: en az 32 karakterlik rastgele gizli imzalama anahtarı; kimseyle paylaşma.
4. `Site visibility`/`Visitor access` ayarının **Public** olduğundan emin ol.
5. Yayına aldıktan sonra iki ayrı tarayıcıdan kupon kaydını, haftalık bakiyeleri ve yeniden deploy sonrası kalıcılığı kontrol et.

### Netlify derleme ayarları

- Build command: boş
- Publish directory: `public`
- Functions directory: `netlify/functions`
- Node.js 18+ / `@netlify/blobs` bağımlılığı `package.json` içinde.

## Önceki V5 verileri

V6 aynı `lojman-bets-v1` Netlify Blobs saklama alanını kullanır. V5'ten kalan `user:{id}` hesapları / şifreleri değişmez. V5 `bet:{id}:{gw}` anahtarlarındaki eski kuponlar hesap sahibinin V6'ya ilk girişinde yeni cüzdana kopyalanır; diğer kullanıcıların tablo görüntüsünde eski kuponlar migrasyon öncesinde de gözükür.

**Uyarı:** Verilerin korunması için siteyi aynı Netlify projesinde güncelle. Yeni Netlify sitesi açarsan eski Blobs verileri taşınmaz. Doğrudan `public` klasörünü drag-and-drop ile yayınlamak Netlify Functions dağıtmaz.

## Bölümler

1. Puan durumu
2. Haftalık eşleşmeler ve sonuçlar
3. Şans Terazisi (xPts)
4. Ezeli Rekabet
5. Rozetler ve Rekorlar (16 kategoride ilk 3)
6. Lojman Betting Arena
7. Haftanın Orospu Çocuğu (sabit: Anıl Özdemir — Uçankuşlarmartılar)

## Sınırlamalar

FPL Draft API'si belgelenmiş/güvenceli bir uygulama sözleşmesi sunmadığından alanların zamanla değişmesi verilerin güncellenmesini engelleyebilir. Netlify Blobs tek anahtar düzeyinde ETag'li koşullu yazma ile aynı menajerin eşzamanlı kuponlarını denetler; uygulama küçük bir arkadaş grubuna göre geliştirilmiştir. Netlify dağıtımındaki gerçek API erişimini ve veritabanını canlı ortamda ayrıca doğrulamak gerekir.

Bu bir taraftar projesidir; Premier League ile ilişkili değildir.V6 yeniden yayınlama
