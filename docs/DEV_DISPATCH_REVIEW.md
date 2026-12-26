# Dispatch arxitekturasi — kod auditi (2026-12-26)

Baza: productiondagi `main` commit `c25469e4`. Quyidagi tahlil source koddan; productiondagi joriy CPU, RAM, queue depth, lokatsiya soni yoki konkret buyurtmaning ayni holati o‘lchanmagan.

## Jonli haydovchi qidirish oqimi

```mermaid
flowchart TD
  A[Sender: yangi buyurtma] --> B[FastAPI: order/router.py]
  B --> C[Order service / PostgreSQL: PENDING]
  C --> D{Qidiruv vaqti keldimi?}
  D -- Yo'q --> E[Worker sweep: har 20 s]
  E --> D
  D -- Ha --> F[RabbitMQ: dispatch.jobs]
  F --> G[Dispatch worker]
  G --> H[Redis: jonli GPS]
  H --> I[PostgreSQL: oxirgi GPS va region fallback]
  I --> J{Mos haydovchi bormi?}
  J -- Ha --> K[DispatchAttempt: PENDING / 60 s]
  K --> L[Redis Pub/Sub va WebSocket: Mini App taklifi]
  K --> M[Telegram bot taklifi]
  K --> N[RabbitMQ delayed: 62 s]
  L --> P{Haydovchi javobi}
  M --> P
  P -- Qabul --> Q[Order: ACCEPTED yoki SCHEDULED]
  P -- Rad --> F
  N --> F
  J -- Yo'q yoki 5 raund --> R[Mijozga narxni oshirish / qayta qidirish taklifi]
```

- `order/service.py:create_order`: buyurtma oldin DBga yoziladi, so'ng dispatch boshlanadi. Hozirgi default — yuklashdan 24 soat oldin qidiruv; yaqin bo‘lsa darhol navbatga.
- `services/queue.py`: durable RabbitMQ, publisher confirms, TTL/dead-letter navbati. `workers/dispatch_worker.py`: default prefetch 5 (bir workerga bir vaqtning o‘zida 5 tagacha in-flight vazifa), maksimal 3 xatolik urinishidan keyin dead queue; 20 s recovery sweep. Uzoq vaqt navbatdan qolgan orderlar 180 s mezoni asosida tiklanadi.
- `tracking_service`: GPS WebSocket 30 s interval (frontend), Redis nuqta default 120 s TTL. DBga davriy sinxronlash; tarixiy nuqta default 6 soatgacha. `services/dispatch.py:_find_next_candidate`: avval jonli nuqtalar, so‘ng DBdagi oxirgi nuqta, keyin viloyat/shahar mosligi. Mashina turi, online availability, blok, hujjat tasdig‘i, mavjudlik sanasi tekshiriladi. Birinchi ikki bosqich masofaga qarab, region bosqichi reliability score bo‘yicha.
- `services/dispatch.py:_run_dispatch_round`: bir raundda bitta nomzod. DBdagi attempt saqlangach Redis signali orqali Mini Appga tez xabar, Telegramga taklif. 60 s ichida qabul/rad. Ko‘pi bilan 5 raund; mos nomzod yo‘q bo‘lsa ham narx oshirish taklifi. Narx oshirish 3 marta bilan cheklangan.
- Driver Home `useDispatchSignal`: WS signal kelganda faqat aktiv taklifni fetch qiladi. WS ishlamasa polling 3 s, ishlasa 30 s zaxira interval. Sender order status signali ham mavjud.

## Arxitektura bahosi

Modular monolith (core FastAPI + PostgreSQL) va alohida worker/servislar: RabbitMQ dispatch, tracking (GPS), support, chat, notification, ixtiyoriy Go pricing. Backend request og‘ir qidiruvni bajarishi o‘rniga navbatga topshiradi. Real-time GPS Redisda; biznes jarayoni PostgreSQLda; biznes eventlar transactional outbox orqali brokerga chiqadi. Bu yaxshi asos, lekin hamma narsa mikroservis emas va hozircha shunday bo‘lishi shart emas.

## Topilmalar / keyingi ustuvor ishlar

| Ustuvorlik | Koddagi dalil | Taklif |
|---|---|---|
| P0 | `accept_attempt` avval attemptni ACCEPTED deb commit qiladi, **keyin** orderni yuklaydi va alohida commitda biriktiradi. `order.driver_id` tekshirilgach OSRM chaqiruvi ham bor; shu oralig‘ida cancel yoki admin assign poygasi yuz berishi mumkin. | Order va attempt holatlarini bitta transaction ichida row lock/CAS bilan yangilash; tarmoq chaqiruvlarini lockdan tashqariga chiqarish. PostgreSQL parallel accept/cancel/admin assign integration test. |
| P0 | `run_dispatch_job` Redis lock 30 s va `release_lock` oddiy DEL; Redis uzilsa fail-open; `DispatchAttempt` modelida order uchun bitta PENDING attemptni majburlovchi partial unique constraint ko‘rinmadi. | Lockga owner token + compare-and-delete; DB darajasida yagona pending attempt invariant; worker retry/idempotency test. |
| P1 | `_find_next_candidate` har bir qidiruvda `get_all_online_drivers` (SCAN + MGET), barcha mos nuqtalarni Python'da saralaydi. DB fallback ham barcha mos haydovchilarni yuklaydi. | Ko‘p haydovchida Redis GEOSEARCH (mashina turi/availability bilan segmentlash) yoki PostGIS spatial index, top-K + DB eligibility tekshiruvi. Avval real trafik va candidate count o‘lchansin. |
| P1 | `_run_dispatch_round` attempt commit va Telegram send o‘rtasida job broker/outbox transaction chegarasi bor. Telegram HTTP 429/timeout workerni ushlab turadi; delayed xabar Telegramdan keyin qo‘yiladi. | Taklif expiry'ni DB commit bilan outboxda garantiyalash, Telegram delivery'ni mustaqil idempotent queue orqali yuborish; Mini App signal va 60 s taymer tashqi APIga bog‘lanmasin. |
| P1 | `_dispatch_next` DB timestamp commit → RabbitMQ publish; broker xatosi sweep orqali 180+ s ichida tiklanadi. | Dispatch intentni DB transaction ichida outboxga qo‘yish va relay/publisher confirm bilan yuborish. |
| P2 | Default last known GPS 6 soat; eski nuqta bo‘yicha eng yaqin haydovchi deb tanlanishi mumkin. | Jonli/oxirgi nuqta ishonchliligini alohida ko‘rsatish; age bo‘yicha penalti yoki hudud fallback, amaliy test. |

## Kuzatuv uchun metrikalar

- Order yaratilishidan birinchi taklifgacha p50/p95/p99.
- Queue depth, oldest unacked job, DLQ count; worker active jobs va retry count.
- Nomzodlar soni va candidate query latency; Redis SCAN/MGET va DB query p95.
- Qabul darajasi, expired/rejected foizi, driver found time.
- GPS freshness, WebSocket reconnect, Telegram delivery time/failed.

Bu PR dizayn va til sozlamasini kiritadi; yuqoridagi dispatch biznes-mantiqi alohida PRlarda test bilan o‘zgartirilishi kerak. Production `main` branchiga ruxsatsiz merge yoki deploy qilinmaydi.
