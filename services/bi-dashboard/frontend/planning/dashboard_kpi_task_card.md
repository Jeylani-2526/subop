# Dashboard Görev Kartı

Bu kart herkese aynıdır. Size nasıl yapacağınız söylenmez, yalnızca ne istendiği yazılır. Takıldığınızda gözlemciye soru sorabilirsiniz, ama cevap olarak yol gösterilmez.

## Durum

Bir şirketin son iki yılın siparişleri elinizin altında. Bu verilerden tek bir dashboard hazırlayacaksınız. Dashboard oluşturucuda **bench_orders_star** veri modelini kullanın.

## Yapmanız gerekenler

Aşağıdaki üç grafiği **tek bir dashboard** içinde oluşturun:

1. **Şehirlere göre toplam sipariş tutarını** gösteren bir **çubuk grafik**.
2. **Aylara göre sipariş sayısını** gösteren bir **çizgi grafik**. Aralık 2024 ile Kasım 2026 arasındaki 24 ayın her biri ayrı bir nokta olarak görünmelidir.
3. Yalnızca **2025 yılındaki siparişlerin toplam tutarını** gösteren bir **tek sayı kutusu**. Bunun için bir filtre kullanın.

Dashboard'a **Satış Özeti** adını verin ve **kaydedin**.

## Bittiğinde

Dashboard'u kaydettiğinizde gözlemciye "bitti" deyin. Sayfanın yenilenip dashboard'un doğru açıldığını gözlemci sonra kontrol eder.

---

## Gözlemci için (katılımcıya gösterilmez)

**Veri seti.** Şema `bench_orders_star`, 5 000 sipariş, 500 müşteri, sabit seed. Aralık 2024 – Kasım 2026, 24 ay, 8 şehir. Kurulum, repo kökünden:

```
python infrastructure/scripts/generate_benchmark_data.py --rows 5000 --tables star
python -m services.warehouse.schema_generator services/warehouse/definitions/bench_orders_star.json
python -m services.warehouse.scd_loader services/warehouse/definitions/bench_orders_star.json
```

Üretici betik doğru çalıştıysa `bench.customers` 500 satır (checksum 53959438686609861777), `bench.orders` 5 000 satır (checksum 247009927403796880845) yazar.

**Doğru sonuçlar** (POST /api/bi/query ile alınmıştır, 29 Aralık 2026 tarihli çalıştırma):

| Grafik | Beklenen |
| --- | --- |
| Çubuk: şehre göre toplam tutar | 8 çubuk. Ankara 1 147 227,74 · Antalya 608 898,67 · Bursa 757 713,18 · Eskişehir 420 756,32 · İstanbul 2 056 858,62 · İzmir 688 348,00 · Muğla 268 984,60 · Şanlıurfa 354 957,39. En yüksek İstanbul, en düşük Muğla. |
| Çizgi: aya göre sipariş sayısı | 24 ayrı nokta, Aralık 2024 (185) ile Kasım 2026 (208) arası. En yüksek Mart 2025 (230), en düşük Kasım 2025 (184). Toplam 5 000. |
| Tek sayı: 2025 yılı toplam tutarı | 3 121 412,78 (ekranda ondalık basamak yuvarlanmış görünebilir). Filtre: yıl, şuna eşit, 2025. |

**Geçti sayılır** ancak: üç grafik de yukarıdaki değerleri gösteriyorsa, dashboard adı "Satış Özeti" ise ve sayfa yenilendikten sonra üçü de aynen geri geliyorsa.

**Hedef.** Üç katılımcının her biri 15:00'in altında bitirmelidir.

**Süre.** Süre, katılımcı Dashboard Oluşturucu'yu açtığı anda başlar. Karta uygun dashboard (üç grafik, yukarıdaki değerler, "Satış Özeti" adı) kaydedildiği anda durur. Karta uymayan bir dashboard kaydedilirse süre durmaz, katılımcı düzeltip yeniden kaydeder. Sayfa yenileme kontrolü süre durduktan sonra yapılır ve süreye dahil değildir; sonucu kayda yazılır. Başlangıç ve bitiş anları zaman tutucunun (Mert) tarih satırlarından alınır, dakika:saniye olarak yuvarlanmadan yazılır.

**Kayıt.** Her katılımcı P1, P2, P3 (yedek: P4) diye anılır. Adlar bu depoya yazılmaz. Gözlemci yol göstermez; yardım istenirse bunu not eder.

**Her katılımcıdan sonra.** Arayüzde dashboard silme düğmesi yoktur. Bir sonraki katılımcı hazır "Satış Özeti"ni görmesin diye, her oturumdan sonra bu veri modelinin kayıtlı dashboard'ları veritabanından silinir:

```
docker exec subop-postgres psql -U subop -d subop -c "DELETE FROM bi_meta.dashboards WHERE schema_id = 'bench_orders_star';"
```

Komut `DELETE n` yazar. Sonra Dashboard listesi boş açılmalıdır; boş değilse sıradaki katılımcı başlamaz. Bu komut bu veri modelindeki bütün dashboard'ları siler, bu yüzden yalnızca oturum için kurulan makinede çalıştırılır.

**Uzaktan katılanlar.** Katılımcı arayüze iki yoldan biriyle ulaşır:

1. Ev sahibi, SUBOP'u çalıştıran bilgisayarın ekranını paylaşır ve katılımcıya uzaktan kontrol verir. Katılımcı bu bilgisayardaki tarayıcıda çalışır. Önce bu yol denenir.
2. Ev sahibi, yığını geçici bir bağlantıyla açar ve her oturumdan sonra bağlantıyı kapatır. Bağlantı yalnızca oturum süresince açık kalır; veri demo veridir.

Prova (dry run) seçilen yolu da sınar: bağlantı kuruluyor mu, katılımcı arayüzü kullanabiliyor mu, süre tutucu başlangıç ve bitişi görebiliyor mu.
