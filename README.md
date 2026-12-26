# Shabaka · شبكة

A playful site that teaches networking from the first cable to a paid job, in English and Arabic. It has a network simulator inside, so every lesson is something you build, not something you read.

**What is in it**

- **Map**: 30 short missions in 8 places. You plug cables, type Cisco commands and watch every packet travel.
- **Simulator**: switches, VLANs, trunks, spanning tree, static routes, OSPF, DHCP, DNS, NAT, access lists, port security, SSH. When a packet is lost it says where and why. IPv4 only.
- **Packet Tracer**: how to get Cisco's program for free, a practice window that shows where to click, and a "do the same in Packet Tracer" list in the missions.
- **Practice**: 12 broken networks to repair, an address game, review questions at growing intervals, and a command book.
- **Work**: certificates and prices, free courses, jobs by region, services to sell, CV and interview questions.
- Points, stars, badges and sounds. Works on phones, in dark mode, with a keyboard, and without internet once saved. Progress stays in the browser; there is no account and no tracking.

## Run it

Needs Node 22.

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Tests the simulator, then checks the content: both languages, card length, answers, and that every goal fails before and passes after its solution. |
| `npm run build` | Checks the types and builds the site into `dist/`. |
| `npm run preview` | Serves `dist/`. |

## Publish it

The site is a folder of plain files that runs on any static host. For GitHub Pages:

1. The repository must be public, or the account must have a paid plan. You may want to rename it first, because the name becomes part of the address.
2. Settings, Pages, Source: **GitHub Actions**.
3. Actions, **Publish**, Run workflow.

## Where things are

| Path | Content |
| --- | --- |
| `content/worlds.yaml` | The map: places and the order of missions |
| `content/missions/` | One file for each mission |
| `content/repair.yaml` | The broken networks |
| `content/closeups.yaml` | Texts of the close-up pictures |
| `content/resources.yaml`, `content/work.yaml` | Certificates, courses, jobs, freelancing. Prices and dates change: check them and update `checked` |
| `src/net/` | The simulator: devices, command line, lab checks |
| `src/ui/` | Drawings, simulator screen, small interactive scenes |
| `src/pages/` | The pages |

Every text is a pair, `[English, Arabic]`. A mission is a list of cards:

```yaml
title: [Your first cable, كابلك الأول]
goal: ["Two PCs talk to each other.", "حاسوبان يتحدثان."]
minutes: 5
steps:
  - title: [Hello, مرحبًا]            # a card to read
    say: ["Short text.", "نص قصير."]
  - ask: [Which one?, أيها؟]           # a question
    options: [[This, هذا], [That, ذاك]]
    answer: 0
    why: ["Because.", "لأن."]
  - title: [Build, ابنِ]               # a network to work on
    net: ["Connect them.", "وصّلهما."]
    start: { devices: { A: { kind: pc, at: [0, 0] }, B: { kind: pc, at: [3, 0] } } }
    goals:
      - { do: ["A cable runs from A to B.", "كابل بين A وB."], run: cable A B, check: { cable: A B } }
```

After a change, `npm test` says what is wrong and in which card.

## Rights

An independent learning site. It is not made, approved or sponsored by Cisco. Cisco, CCNA and Packet Tracer are trademarks of Cisco Systems, Inc. All pictures are drawn for this site. Cisco's documents are linked, not copied.
