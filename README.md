# Hana Inventory

A Korean-language inventory and purchasing app for a single Korean grocery store. It is an Android and iPhone app, made to be used on the shop floor.

The store's register runs on [Clover](https://www.clover.com/) POS. The first version works on its own and keeps its own stock counts. Connecting it to Clover is a later step.

> **Status: all three stages of the first version are built.** Stock, ordering, and invoice receiving work. The app has not been tried in the store or on real phones yet, and it is not connected to Clover.

## Why

The store buys from several suppliers, and the same product often comes from more than one of them. Each supplier uses its own item code, its own product name, and sometimes a different barcode. Prices differ between suppliers and change from one invoice to the next.

The register tracks what is sold, but it does not know that two barcodes are the same product, which supplier was cheaper last time, or whether a low item has already been reordered. Today the owners keep track of that by hand. This app does it for them, in Korean.

## What the first version does

| # | Feature | Description |
|---|---------|-------------|
| 1 | **Stock management** | The app holds one stock count per product. The owner counts each product once at the start, then corrects a count by typing it or adding and removing pieces or boxes. Every change is recorded with its reason. |
| 2 | **Low-stock dashboard** | Products with 5 or fewer left appear on the dashboard, marked as ordered or not ordered. Ordered products stay on the dashboard until the owner confirms they arrived and stock is updated. |
| 3 | **Product grouping** | The same product under different names, codes, and barcodes is managed as one product with one stock count. |
| 4 | **Supplier price comparison** | When reordering, the app shows the last price paid to each supplier so the owner can choose where to buy. |
| 5 | **Invoice receiving** | A PDF received by email, or a photo of the paper, is read into a checklist. A product the app has not seen before can be joined to a similar one or added as new with a name and category. Once the owner confirms it, stock and the latest purchase prices update together. |
| 6 | **Barcode scanning** | Scanning any barcode in a group with the phone camera opens the product under the name it was first registered with. From there the owner can check and update the quantity and see past orders, newest first. Unknown barcodes can be added as new products. |
| 7 | **Purchase orders by email** | The owner sets quantities, the app sorts the order by supplier, and each supplier gets its own order email, written in Korean. |
| 8 | **Inventory by category** | The full inventory opens as broad categories such as snacks, drinks, and noodles. Tapping one shows its products and quantities, and a search bar at the top finds any product by name or barcode. Categories can be renamed, added, and deleted, and many products can be moved, stopped, or deleted at once. |

After login the app opens on the dashboard. A drawer menu on the right leads to the other screens.

## How it fits together

```mermaid
flowchart LR
    A[Owner updates the count] --> C{5 or fewer left?}
    C -- yes --> D[Low-stock alert]
    D --> E[Compare each supplier's last price]
    E --> F[Order emailed to the supplier]
    F --> G[Goods and invoice arrive]
    G --> H[Stock and latest price updated]
    H --> C
```

## Core concepts

- **Product:** what the owner thinks of as one item. It has one name and one stock count.
- **Barcode:** a product can have many. Any of them leads to the same product.
- **Supplier item:** how one supplier sells that product, with its own code, name, pack size, and price history.
- **Stock movement:** one line for every change to a stock count, with the reason. Sales from Clover will arrive as one more reason.

One product can have many barcodes and many supplier items. Grouping, supplier prices, and scanning all build on this structure.

## Scope

The first version is for one store. Until Clover is connected, a sale at the register does not lower the count in the app, and a new product has to be added to the register separately. Support for several stores, accounting, and customer-facing features are out of scope.

## Roadmap

- [x] Collect requirements from the store
- [x] Agree on the workflow and data design ([design doc, in Korean](docs/superpowers/specs/2026-12-29-mart-inventory-app-design.md))
- [x] Choose the screen designs, one screen at a time
- [x] Write the implementation plans (in Korean)
- [x] Stage 1, stock: login, inventory, scanning, product grouping, first count ([plan](docs/superpowers/plans/2026-12-29-1-stock.md))
- [x] Stage 2, ordering: dashboard, price comparison, order emails ([plan](docs/superpowers/plans/2026-12-29-2-order.md))
- [x] Stage 3, receiving: invoice PDFs and photos, checklist, stock and price updates ([plan](docs/superpowers/plans/2026-12-29-3-receive.md), [reading trial, in Korean](docs/read-test.md))
- [x] Tidying: edit categories, add products from inside one, and change many products at once ([plan](docs/superpowers/plans/2026-12-30-5-tidy.md))
- [ ] Try it in the store on real phones and adjust
- [ ] Later: connect Clover so that sales lower the stock ([outline](docs/superpowers/plans/2026-12-29-4-clover-later.md))

## Running it

The server, the web app, the database, and a daily backup start together with Docker. Served over HTTPS, the web app installs on a phone's home screen without a store, with barcode scanning and photos ([guide, in Korean](docs/deploy.md#5-휴대폰에서-쓰기)). The native app opens in Expo Go until it is published.

```bash
cp .env.example .env
```

```bash
docker compose up -d --build
```

[docs/run.md](docs/run.md) (in Korean) covers the store account, loading the supplier table, opening the app on a phone, and putting a backup back.

To run it on the internet instead, [docs/deploy.md](docs/deploy.md) (in Korean) puts the server on Google Cloud Run and the database on Supabase, step by step, within their free tiers.

| Folder | What is in it |
|---|---|
| `app` | The Expo app for Android, iPhone, and the web |
| `server` | The Fastify API and its PostgreSQL migrations |
| `packages/core` | Calculations both sides share: barcodes, pack sizes, money, Korean text |
| `e2e` | Browser tests against the exported web app and a real server |
| `deploy` | The script that puts the server on Google Cloud Run |

## Data and privacy

This repository is public. Do not commit invoices, supplier names or prices, API tokens, or any other store data.
