# Hana Inventory

A Korean-language inventory and purchasing app for a single Korean grocery store that runs on [Clover](https://www.clover.com/) POS. It is an Android and iPhone app, made to be used on the shop floor.

> **Status: design phase.** There is no application code yet. This document describes what the app is for and what the first version will do.

## Why

The store buys from several suppliers, and the same product often comes from more than one of them. Each supplier uses its own item code, its own product name, and sometimes a different barcode. Prices differ between suppliers and change from one invoice to the next.

Clover tracks what is sold, but it does not know that two barcodes are the same product, which supplier was cheaper last time, or whether a low item has already been reordered. Today the owners keep track of that by hand. This app does it for them, in Korean.

## What the first version does

| # | Feature | Description |
|---|---------|-------------|
| 1 | **Clover sync** | Stock comes from Clover. When an item is sold at the register, the app shows the new quantity without anyone typing it in. |
| 2 | **Low-stock dashboard** | Products with 5 or fewer left appear on the dashboard, marked as ordered or not ordered. Ordered products stay on the dashboard until the owner confirms they arrived and stock is updated. |
| 3 | **Product grouping** | The same product under different names, codes, and barcodes is managed as one product with one stock count. |
| 4 | **Supplier price comparison** | When reordering, the app shows the last price paid to each supplier so the owner can choose where to buy. |
| 5 | **Invoice receiving** | A PDF received by email, or a photo of the paper, is read into a checklist. A product the app has not seen before can be joined to a similar one or added as new with a name and category. Once the owner confirms it, stock and the latest purchase prices update together. |
| 6 | **Barcode scanning** | Scanning any barcode in a group with the phone camera opens the product under the name it was first registered with. From there the owner can check and update the quantity and see past orders, newest first. Unknown barcodes can be added as new products. |
| 7 | **Purchase orders by email** | The owner sets quantities, the app sorts the order by supplier, and each supplier gets its own order email, written in Korean. |
| 8 | **Inventory by category** | The full inventory opens as broad categories such as snacks, drinks, and noodles. Tapping one shows its products and quantities, and a search bar at the top finds any product by name or barcode. |

After login the app opens on the dashboard. A drawer menu on the right leads to the other screens.

## How it fits together

```mermaid
flowchart LR
    A[Sale at the register] --> B[Stock goes down]
    B --> C{5 or fewer left?}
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

One product can have many barcodes and many supplier items. Grouping, supplier prices, and scanning all build on this structure.

## Scope

The first version is for one store on one Clover account. Support for several stores, accounting, and customer-facing features are out of scope.

## Roadmap

- [x] Collect requirements from the store
- [x] Agree on the workflow and data design ([design doc, in Korean](docs/superpowers/specs/2026-12-29-mart-inventory-app-design.md))
- [ ] Choose the screen designs, one screen at a time
- [ ] Build the beta
- [ ] Test with the store's Clover account and real phones

## Data and privacy

This repository is public. Do not commit invoices, supplier names or prices, API tokens, or any other store data.
