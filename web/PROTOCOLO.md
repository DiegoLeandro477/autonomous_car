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
 "faixa":57}
```
- `K` = fx, fy, cx, cy da câmera (pixels). `dist` = k1..k4 do modelo *fisheye* do OpenCV.
- `H` = homografia 3×3 (por linhas) **chão (cm) → pixel sem distorção**, com `H[8] > 0`.
  Vem da calibração (folha com 4 marcas medidas no chão).
- `bird` = área da vista de cima (1 px = 1 cm).
- `carro.vmax` (m/s) e `carro.rpm_max` = fundo de escala dos mostradores redondos de velocidade e rodas.

### `params`: uma vez, logo depois do `cfg`: a lista de ajustes
A página monta o quadrante de ajustes **só com o que vier aqui**. Para criar um ajuste novo, basta o P4 mandá-lo.
```json
{"t":"params","grupos":[
  {"nome":"Direção","icone":"direcao","itens":[
    {"k":"kp","nome":"Kp","desc":"força da direção","tipo":"slider","min":0,"max":3,"passo":0.05,"v":1.2,"gravado":1.0},
    {"k":"controle","nome":"Método","desc":"como calcula o servo","tipo":"selecao",
     "opcoes":[{"v":"pp","nome":"Pure pursuit"},{"v":"pid","nome":"PID no erro lateral"}],"v":"pp","gravado":"pp"}]},
  {"nome":"Visão","icone":"visao","itens":[
    {"k":"sat_max","nome":"Saturação máx.","desc":"ignora cores","tipo":"numero","min":0,"max":255,"passo":1,"v":80,"gravado":80},
    {"k":"media_trac","nome":"Média do tracejado","desc":"decide C por vários quadros","tipo":"marcar","v":true,"gravado":true}]}]}
```
- `icone` do grupo (opcional): `velocidade`, `direcao`, `visao`, `motor`, `bateria`, `sensor`, `carro` ou `geral` (padrão). Os desenhos ficam na página.
- `tipo`: `slider` ou `numero` (os dois viram a bolinha que enche: arrastar pra cima = máximo, pra baixo = mínimo, Shift = meio passo), `selecao` (lista, com `opcoes`), `marcar` (caixinha, valor true/false).
- `min`, `max`, `passo`, `un` (unidade, opcional) valem para `slider` e `numero`. `desc` é bem curta (uma linha).
- `v` = valor **em uso agora** (RAM). `gravado` = valor guardado na **NVS** (o que volta depois de reiniciar).
  Se forem diferentes, a página mostra a bolinha amarela.
- **Carro físico:** um item com chave `carro.<campo>` (ex.: `carro.entre_eixos`, `carro.largura`) também
  substitui `cfg.carro.<campo>` na página, então o mini mapa e o caminho previsto passam a usar a medida nova.
  Campos que a página entende: `entre_eixos`, `bitola`, `largura`, `comprimento`, `altura` (cm), `roda` (diâmetro, mm),
  `cam_frente`, `cam_altura` (cm), `cam_incl` (°). Exemplo de grupo:
  ```json
  {"nome":"Carro físico","icone":"carro","itens":[
    {"k":"carro.entre_eixos","nome":"Entre eixos","desc":"do eixo traseiro ao dianteiro","tipo":"numero","min":16,"max":50,"passo":0.5,"un":"cm","v":20,"gravado":20},
    {"k":"carro.roda","nome":"Roda","desc":"diâmetro","tipo":"numero","min":40,"max":120,"passo":1,"un":"mm","v":65,"gravado":65}]}
  ```
  min/max sugeridos = limites da regra FIRA. O firmware usa esses valores nas contas (pure pursuit, odometria,
  velocidade). Se mudar `cam_altura`/`cam_incl`/`cam_frente`, o P4 precisa recalcular a homografia e mandar um `cfg` novo.

### `par_ok`: resposta a cada `par` recebido
`{"t":"par_ok","k":"kp","v":1.2}`: o valor que o P4 **realmente aplicou** (já limitado entre min e max).

### `gravado`: resposta ao `gravar`
`{"t":"gravado","ok":true}`: tudo o que está em uso foi gravado na NVS (`ok:false` se a gravação falhou).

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

### `sis`: saúde do P4 (1 por segundo, ~700 bytes), mostrada no quadrante "Sistema"
```json
{"t":"sis","versao":"0.1.0","idf":"5.4","compilado":"2026-12-13 20:10","reset":"ligou","placa":"FireBeetle 2 ESP32-P4",
 "uptime":754,"mhz":360,"cpu":[17.2,30.4],"temp":48.1,
 "ram":{"livre":189440,"total":524288,"min":171008},
 "psram":{"livre":22145024,"total":33554432},
 "wifi":{"modo":"ap","ssid":"carro-p4","canal":6,"rssi":-52,"clientes":1,"ip":"192.168.4.1"},
 "tarefas":[{"nome":"deteccao","core":1,"prio":19,"cpu":13.3,"pilha":1649}]}
```
- `cpu` = % de uso de cada núcleo no último segundo (100 − IDLE). `tarefas[].cpu` = % de um núcleo,
  `core` = 0, 1 ou -1 (sem núcleo fixo), `pilha` = menor pilha livre em bytes (`uxTaskGetStackHighWaterMark`).
  No firmware: `uxTaskGetSystemState` com `configGENERATE_RUN_TIME_STATS` ligado; diferença entre duas leituras = último segundo.
  Não mande as tarefas `IDLE0/IDLE1` na lista.
- `ram` = heap interna (`heap_caps_get_info(MALLOC_CAP_INTERNAL)`), `min` = `heap_caps_get_minimum_free_size`. `psram` = `MALLOC_CAP_SPIRAM`.
- `temp` = sensor interno (`temperature_sensor_get_celsius`). `reset` = `esp_reset_reason()` em texto:
  `ligou`, `software`, `panic`, `watchdog`, `brownout` (queda de tensão: a página pinta de vermelho).
- `wifi`: o P4 não tem rádio; na FireBeetle o Wi-Fi vem do ESP32-C6 via esp_hosted. `modo` = `ap` (rede do carro) ou `sta` (rede da casa).
- Pilha livre abaixo de 512 B aparece em vermelho com ⚠ na página.

### `pong`: resposta ao `ping`
```json
{"t":"pong","n":12345.6}
```
Devolve o mesmo `n` na hora. A página mede o tempo de ida e volta (ping) e, sozinha, quantos KB/s está recebendo.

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
{"t":"par","k":"kp","v":1.2}      // mudou um ajuste (mandado quando sai do campo / solta o slider). O P4 aplica na hora, sem gravar
{"t":"gravar"}                    // grava todos os valores em uso na NVS
{"t":"cmd","c":"iniciar"}         // iniciar | parar (corta os motores na hora)
{"t":"modo","v":"manual"}         // auto | manual
{"t":"man","vel":0.4,"dir":-12}   // só no modo manual, 20 por segundo
{"t":"ping","n":12345.6}          // a cada 2 s; responda {"t":"pong","n":<o mesmo n>}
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
