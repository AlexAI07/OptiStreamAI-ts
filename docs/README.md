# OptiStreamAI Documentation

Complete developer and user documentation for the OptiStreamAI system. Start with
the [project README](../README.md) for an overview, then use the guides below.

## Table of contents

| Guide | For | What it covers |
| --- | --- | --- |
| [INSTALLATION.md](INSTALLATION.md) | Everyone | Prerequisites, install, run, build, common fixes |
| [USAGE.md](USAGE.md) | QA / Data / Ops | Navigating modules, filters, reading KPIs, end-to-end investigation workflow |
| [CONFIGURATION.md](CONFIGURATION.md) | Engineers | Every tunable value, where it lives, how to change it safely |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Engineers | System design and data flow, with Mermaid diagrams (rendered images in `diagrams/`) |
| [TECH_STACK.md](TECH_STACK.md) | Engineers / Stakeholders | Libraries actually used and why |
| [API_AND_DATA_MODEL.md](API_AND_DATA_MODEL.md) | Engineers | Types, schemas, and internal service functions (there is no HTTP API) |
| [CONNECTING_SOURCES.md](CONNECTING_SOURCES.md) | Engineers | Current generated-data approach; proposed BigQuery/Pub/Sub/Kafka/file connectors |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Everyone | Install/runtime/build problems and fixes |
| [EXTENDING_OPTISTREAMAI.md](EXTENDING_OPTISTREAMAI.md) | Engineers | Add streams, rules, detectors, widgets, connectors, notifications |

## Rendered architecture diagrams

PNG exports of the architecture diagrams live in
[`diagrams/`](diagrams/) for use in slides and documents:

- `system-architecture.png`
- `data-flow.png`
- `incident-correlation.png`
- `feedback-loop.png`

The Mermaid source for each is in `diagrams/*.mmd` and is also embedded inline in
[ARCHITECTURE.md](ARCHITECTURE.md).
