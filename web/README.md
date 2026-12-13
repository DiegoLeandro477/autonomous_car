# Painel web do carro

Página de depuração e calibração servida pelo ESP32-P4 (só para testes; na prova da FIRA não pode haver controle por rádio).
HTML/CSS/JS puros, sem bibliotecas, cerca de 30 KB.

- Abra `index.html` direto no navegador para ver o painel funcionando com **dados fictícios** (`fonte-simulada.js`). Para testar o aviso de bateria baixa: `index.html?bat=10.3`.
- Para usar com o P4 de verdade, apague a linha `<script src="fonte-simulada.js">` do `index.html`. A página passa a
  conectar sozinha em `ws://<ip do P4>/ws`.

Documentação:
- [PROTOCOLO.md](PROTOCOLO.md): formato de todas as mensagens P4 ⇄ página.
- [P4_QUADRANTE_CAMERA.md](P4_QUADRANTE_CAMERA.md): o que o firmware do P4 precisa calcular e mandar para o quadrante da câmera.
