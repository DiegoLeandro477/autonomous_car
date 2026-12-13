# Protocolo P4 ⇄ página (WebSocket `ws://<ip do P4>/ws`)

O P4 **não desenha nada**. Ele manda números; o navegador desenha.

## Coordenadas (iguais em todas as mensagens)

- Chão visto de cima, em **centímetros**, a partir do ponto do chão logo abaixo da câmera.
- `x` = lateral, **+ para a direita**. `y` = para a frente.
- Cada linha é uma curva `x = a·y² + b·y + c`, válida de `y0` até `y1`.
- Ângulos em graus. Direção (servo) **+ = virar para a direita**.

## P4 → página (texto JSON)

### `cfg`: uma vez, logo que conecta
```json
{"t":"cfg","v":1,
 "img":[320,240],
 "K":[190.99,190.99,160,120],
 "dist":[-0.01,0,0,0],
 "H":[190.99,145.01,1690.5, 0,28.04,5595.2, 0,0.9063,10.565],
 "bird":{"x":[-100,100],"y":[10,150]},
 "carro":{"cam_frente":20,"entre_eixos":20,"bitola":15,"largura":18,"servo_max":30,"vmax":0.26,"rpm_max":76},
 "faixa":57,
 "par":{"vel":70,"olhar":70,"kp":1.0,"kd":0.05,"delta":35},
 "padrao":{"vel":70,"olhar":70,"kp":1.0,"kd":0.05,"delta":35}}
```
- `K` = fx, fy, cx, cy da câmera (pixels). `dist` = k1..k4 do modelo *fisheye* do OpenCV.
- `H` = homografia 3×3 (por linhas) **chão (cm) → pixel sem distorção**, com `H[8] > 0`.
  Vem da calibração (folha com 4 marcas medidas no chão).
- `bird` = área da vista de cima (1 px = 1 cm).
- `carro.vmax` (m/s) e `carro.rpm_max` = fundo de escala dos mostradores redondos de velocidade e rodas.
- `par` = valores atuais dos ajustes; `padrao` = valores de fábrica.

### `det`: a cada quadro da detecção (~30 por segundo, ~300 bytes)
```json
{"t":"det","n":1234,"ms":41230,
 "L":{"E":{"p":[0.0012,-0.05,-86.1],"q":0.81,"tipo":"continua","y":[38,150]},
      "C":{"p":[0.0011,-0.04,-28.7],"q":0.92,"tipo":"tracejada","y":[22,148]},
      "D":{"p":[0.0010,-0.03,28.4],"q":0.97,"tipo":"continua","y":[17,150]}},
 "alvo":[1.2,70],"err":-0.4,"ang":0.8,
 "odo":[812.4,-150.2,3.5],
 "rota":[[0,-20],[0.1,-10],[0.3,0],[0.6,10],[1.0,20],[1.2,70],[1.5,80]]}
```
- `L` só tem as linhas achadas neste quadro. `p` = [a, b, c]. `q` = confiança 0..1.
  `tipo` = `continua`, `tracejada` ou `?`.
- `alvo` = ponto [x, y] que o carro está mirando (centro da faixa da direita).
- `err` = erro lateral (cm, + = carro à direita do centro). `ang` = erro de ângulo (°).
  Sem linhas, `alvo`, `err` e `ang` não vêm.
- `rota` = trajeto que o carro planeja fazer, pontos [x, y] do eixo traseiro (y = -20) até onde as linhas
  vão. O mini mapa desenha um corredor da largura do carro em cima dela e pinta de laranja onde
  uma roda passaria em cima de uma linha. (Depois os obstáculos entram aqui também.)
- `odo` = odometria dos encoders: posição do eixo traseiro [x cm, y cm, ângulo °] num referencial fixo
  que começa onde o carro ligou (ângulo + = virou para a esquerda). O mini mapa 3D usa isso para
  "prender" no chão as linhas que já passaram e desenhá-las ao lado e atrás do carro.

### `tel`: estado do carro (~10 por segundo)
```json
{"t":"tel","ms":41300,"est":"rodando","modo":"auto","vel":0.18,"rpm":[53,54],"dir":-0.6,
 "bat":11.82,"fps":30,"det_ms":4.1,"voltas":2,"volta_s":68.4,"temp":48.5}
```
`est` = `rodando` | `parado` | `emergencia` (emergência é disparada pelo próprio P4, por exemplo bateria muito baixa). `vel` em m/s. `bat` em volts (3S). `temp` = °C do chip.

### `log`: avisos
```json
{"t":"log","ms":41300,"nivel":"aviso","txt":"Saiu da faixa."}
```
`nivel` = `info` | `aviso` | `erro`.

## P4 → página (binário): imagem
1 byte de tipo (`1`) + JPEG, ~10 por segundo (5 também serve), no tamanho `img`.
O pedido `img` da página escolhe o conteúdo: `foto` = foto da câmera; `filtro` = máscara do limiar
(fundo preto, tinta branca).

## Página → P4 (texto JSON)
```json
{"t":"img","v":"foto"}            // foto | filtro
{"t":"par","k":"kp","v":1.2}      // vel | olhar | kp | kd | delta
{"t":"cmd","c":"iniciar"}         // iniciar | parar (corta os motores na hora)
{"t":"modo","v":"manual"}         // auto | manual
{"t":"man","vel":0.4,"dir":-12}   // só no modo manual, 20 por segundo
```

### Modo manual (só para testes; proibido na prova)
- `vel` de −0,5 (ré) a 1 (fração da velocidade máxima); `dir` em graus (+ = direita).
- O carro só anda se o estado for `rodando` (botão Iniciar) e não estiver em emergência.
- **Homem-morto:** se o P4 ficar **0,4 s sem receber `man`**, ele zera a velocidade e centraliza o servo.
  (A página manda `man` mesmo com o joystick parado, como "sinal de vida".)
- `tel.modo` informa o modo atual (`auto` | `manual`).

## Trocar a simulação pelo P4
No `index.html`, apague a linha `<script src="fonte-simulada.js">`. Sem ela, a página conecta
sozinha em `ws://<endereço de onde veio a página>/ws`. O P4 serve `index.html`, `estilo.css`,
`app.js` e `fonte-ws.js` (cerca de 26 KB; uns 8 KB com gzip).
