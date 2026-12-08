# Integración temporal comercial v1

Base `develop/comercial` 05538558950574f48f3b8d78c05eb873f6af33d6. Integra árboles de PR #7 be83cf2, #8 23a19fe, #9 2a60764 y #10 8d728e8. No se fusionaron los PR ni se modificó la base. Se conservaron ambas suites SQL y sus pruebas concurrentes al resolver el conflicto de `scripts/qa/database.sh`. La migración de métricas 2A se copió al identificador 20261208210257 en esta rama para evitar una versión duplicada con la migración de cumpleaños 1A; su SQL no se modificó. Ningún archivo histórico se cambió. Tipos y lockfile son los del PR #7/base, sin resolución adicional.

El receptor Kommo del PR #5 no está presente ni habilitado; las pruebas de 1B son fixtures sin red. El replay usa aislamiento, sustituciones y shims documentados; no certifica Lovable Cloud. Los diagnósticos históricos permanecen en su workflow separado. La integración no autoriza desplegar ni aplicar migraciones remotas.
