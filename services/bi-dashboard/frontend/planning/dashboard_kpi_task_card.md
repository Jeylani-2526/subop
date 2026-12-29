# Dashboard Görev Kartı

Bu kart herkese aynıdır. Size nasıl yapacağınız söylenmez, yalnızca ne istendiği yazılır. Takıldığınızda gözlemciye soru sorabilirsiniz, ama cevap olarak yol gösterilmez.

## Durum

Bir şirketin son iki yılın siparişleri elinizin altında. Bu verilerden tek bir dashboard hazırlayacaksınız.

## Yapmanız gerekenler

Aşağıdaki üç grafiği **tek bir dashboard** içinde oluşturun:

1. **Şehirlere göre toplam sipariş tutarını** gösteren bir **çubuk grafik**.
2. **Aylara göre sipariş sayısını** gösteren bir **çizgi grafik**.
3. Tüm siparişlerin **toplam tutarını** gösteren bir **tek sayı kutusu**.

Dashboard'a **Satış Özeti** adını verin ve **kaydedin**.

## Bittiğinde

Sayfayı yenileyin. Dashboard'unuz üç grafiğiyle birlikte aynen açılıyorsa görev tamamdır. Gözlemciye "bitti" deyin.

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
| Çizgi: aya göre sipariş sayısı | 24 nokta, Aralık 2024 (185) ile Kasım 2026 (208) arası. En yüksek Mart 2025 (230), en düşük Kasım 2025 (184). Toplam 5 000. |
| Tek sayı: toplam tutar | 6 303 744,52 (ekranda ondalık basamak yuvarlanmış görünebilir). |

**Geçti sayılır** ancak: üç grafik de yukarıdaki değerleri gösteriyorsa, dashboard adı "Satış Özeti" ise ve sayfa yenilendikten sonra üçü de aynen geri geliyorsa.

**Kayıt.** Her katılımcı P1, P2, P3 (yedek: P4) diye anılır. Adlar bu depoya yazılmaz. Süre, katılımcı göreve başladığında başlar ve sayfa yenilendikten sonra dashboard doğru açıldığında durur. Gözlemci yol göstermez; yardım istenirse bunu not eder.
