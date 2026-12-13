# CiberNodo v0.1 (prototipo)

Juego de estrategia en simulación pura — MultiSoftCreations.

## Qué incluye (v0.1)
- Login con cuenta unificada MultiSoftCreations (Firebase `multisoftcreationsdatabase`)
- Colección Firestore: `CIBERNODO/{uid}`
- Editor de red: colocar / mover / conectar / mejorar nodos, temporizadores de construcción
- Recursos ($ y ₿) que se generan con el tiempo
- Ataque contra 3 redes de la máquina (dificultad 1–3) con flujo completo
- Programas de casa: Pulso, Enjambre, Ariete, Sigilo
- Botín, nivel de buscado, reporte al terminar
- Códigos de prueba (solo cuentas Ric / Jarvis) vía Firestore
- Móvil primero (canvas con pan/zoom táctil)

## Estructura
```
CIBERNODO/
  index.html
  css/styles.css
  javascript/
    firebase-config.js
    auth.js
    programs.js
    network.js
    economy.js
    attack.js
    main.js
```

## Criterios de aceptación
1. Login + red que persiste al recargar
2. Diseñar red y alejar núcleo de accesos
3. Atacar red de máquina de punta a punta
4. Temporizadores de construcción (acelerables con código de prueba)
5. Sin errores de consola; jugable en celular

## Después
PvP, ranking, clanes, chat, eventos, skins.
