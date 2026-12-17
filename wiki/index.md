---
title: "Wiki Index"
type: "reference"
created: "2026-09-01"
sources: ["docs/pos-spec/M03-zonas-mesas.md", "docs/pos-spec/M00-base.md"]
tags: ["indice"]
aliases: ["index"]
updated: "2026-12-17"
---

# Índice del Wiki Monky.com

Catálogo de todas las páginas en el wiki. Se actualiza con cada ingesta.

## Entities
*Personas, organizaciones, proyectos específicos*

- [[Roles del Sistema]] — Definición de Cliente, Mesero, Cocina, Admin, Superadmin (5 roles)

## Concepts
*Ideas, teorías, frameworks, principios*

- [[Flujos Operativos del MVP]] — Los 3 flujos principales: Pedido, Llamada al Mesero, Solicitud de Cuenta
- [[MVP - Alcance y Especificaciones]] — Qué entra y qué no entra en el MVP
- [[Mapa de Pantallas - General]] — Arquitectura de 4 experiencias (Cliente, Mesero, Cocina, Admin) con 38 pantallas totales
- [[Pantallas del Cliente - Detalles]] — Especificación detallada de las 11 pantallas de experiencia del cliente (mobile-first)
- [[Arquitectura Técnica MVP]] — Stack tecnológico, modelo de datos, infraestructura (Next.js + Supabase + PostgreSQL)
- [[Reglas de Negocio MVP]] — 26 reglas que el sistema debe enforzar (validaciones, restricciones)
- [[Panel del Admin]] — Hoy, Personal, Ventas y cobro en Configuración para dueño/administrador (2026-09-28)
- [[Inventario y Ganancias]] — Insumos, recetas, compras, conteo, proveedores, gastos y ganancia real (2026-12-17)
- [[Modelo de Datos Definitivo]] — **NUEVO** — Schema SQL seguro con 11 tablas, ENUMs, índices, RLS, validaciones server-side (DATABASE DESIGN V2)

## Syntheses
*Síntesis cross-referenciadas y análisis integrados*

- [[Proyecto QR - Visión General]] — Síntesis completa del proyecto: visión, problema, solución, propuesta de valor, fases
- [[Fase UX — Wireframes (Síntesis)]] — Resumen de wireframes para Cliente, Mesero y Cocina
- [[Estado del Sistema — Auditoría 2026-09-26]] — Qué existe, qué está a medias, qué falta; bugs y riesgos
- [[Estado del Sistema — Auditoría 2026-09-28]] — Producción con cobro y reportes, P0/P1/P2 actualizado
- [[Diseño: Cobro y Caja, Reportes, Inventario y Costos]] — Base de datos para los tres módulos

## Comparisons
*Análisis comparativos entre fuentes o conceptos*

- [[Análisis: Problema vs Solución]] — Mapeo de cada problema con su solución en el sistema QR

## References
*Referencias y fuentes originales*

- [[Fuentes Originales]] — Catálogo completo de los 7 documentos markdown en raw/assets con descripción y enlaces
- [[Índice de Búsqueda]] — Guía rápida de referencia: si la IA no sabe algo, busca aquí dónde encontrarlo en raw/

## Sources (raw/assets)
*Documentos originales (source of truth)*

- PROYECTO_ SISTEMA DIGITAL DE ATENCIÓN Y PEDIDOS PARA RESTAURANTES.md — Documento completo: visión, problema, solución, fases, users
- Roles y flujo operativo — MVP.md — Roles y flujos operativos con 10 reglas fundamentales
- MAPA DE PANTALLAS — MVP.md — 38 pantallas: Cliente (11), Mesero (10), Cocina (5), Admin (12)
- PROYECTO — FASES UX, REGLAS DE NEGOCIO, DATOS Y ARQUITECTURA DEL MVP.md — Arquitectura técnica, modelo de datos, reglas de negocio, sprints
- FASE UX — WIREFRAMES DEL CLIENTE MOBILE.md — Wireframes detallados para cliente (mobile-first)
- FASE UX — WIREFRAMES DEL MESERO.md — Wireframes detallados para mesero
- FASE UX — WIREFRAMES DE COCINA.md — Wireframes detallados para cocina

---

**Estadísticas**
- Total páginas: 20 (+ index + log = 22) ⬆️ +1
- Entidades: 1
- Conceptos: 9 ⬆️ +1 (Inventario y Ganancias)
- Síntesis: 5 ⬆️ +2 (Estado 2026-09-28, Diseño de Cobro)
- Comparaciones: 1
- Referencias: 2 (Fuentes Originales + Índice de Búsqueda)
- Fuentes ingestionadas: 8 (raw/assets)

**Última actualización**: 2026-12-17 — Inventario y ganancias; ver [[Activity Log]] y [registro de QA](../app/TESTING.md).
