# Painel web: quadrante da câmera (canto de cima à esquerda). O que o P4 precisa fazer

Este arquivo é para quem for programar o firmware do FireBeetle 2 ESP32-P4 (inclusive o Claude Code).
Ele diz **o que o P4 calcula e manda** para o quadrante da câmera do painel web e **o que fica com o navegador**.
O formato de cada mensagem está em `PROTOCOLO.md`; aqui está o porquê e o como.

Arquivos da página: `index.html`, `estilo.css`, `app.js`, `vista3d.js`, `fonte-ws.js`
(o `fonte-simulada.js` é só a simulação e **não** vai para o P4).

---

## 1. Regra de ouro: o P4 não desenha nada

| Quem faz | O quê |
|---|---|
| **P4** | captura, limiar (filtro), detecção E/C/D, ajuste das curvas, alvo, rota, controle do servo, odometria, JPEG |
| **Navegador** | desenhar linhas por cima da imagem (aplicando a distorção da lente), mini mapa 3D, rastro das linhas que já passaram, aviso laranja de roda em cima da linha, gráficos |

O P4 manda **números** (~300 bytes por quadro, 30×/s) e, só quando pedido, uma **imagem JPEG** (~10×/s).
Nunca gastar CPU do P4 com coisas visuais.

---

## 2. Convenções (usar em todo o firmware)

- Chão visto de cima, em **centímetros**, origem no ponto do chão **logo abaixo da câmera**.
  - `x` = lateral, **+ = direita**.
  - `y` = para a frente.
- O eixo traseiro fica em `y = -cam_frente` (hoje 20 cm, a confirmar no carro).
- Cada linha é `x = a·y² + b·y + c`, válida de `y0` a `y1`.
- Direção do servo em graus, **+ = virar para a direita**. Limite ±`servo_max` (30°).
- `err` (erro lateral, cm): **+ = carro à direita** do centro da faixa.
- Odometria `odo`: referencial fixo do mundo, em cm e graus, **ângulo + = virou para a esquerda** (anti-horário).

> O detector em Python (`deteccao-faixas/sim/detector.py`) trabalha na vista de cima em pixels
> (1 px = 1 cm, coluna 0 = 1 m à esquerda, linha 0 = 1,50 m à frente). Para converter para a convenção acima:
> `x_cm = col + 0,5 − 100`, `y_cm = 150 − (lin + 0,5)`. Refaça o ajuste do polinômio já em cm.

---

## 3. Conexão

- Servidor HTTP do ESP-IDF (`esp_http_server`) servindo os arquivos da página (de preferência já em gzip, no flash).
- WebSocket em **`/ws`**, no mesmo endereço e porta. A página conecta sozinha em `ws://<ip do P4>/ws`.
- Só **um** cliente por vez é suficiente. Se a conexão cair, a página tenta de novo sozinha.
- Usar só para **teste e calibração**: na prova da FIRA é proibido controlar o carro por rádio.

### Ao conectar: mandar `cfg` uma vez
| Campo | De onde vem |
|---|---|
| `img` [w,h] | resolução da imagem que será enviada (ex.: 320×240) |
| `K` [fx,fy,cx,cy], `dist` [k1..k4] | **calibração da lente** com tabuleiro de xadrez + `cv2.fisheye.calibrate` (feita uma vez no PC e gravada no P4). Se a imagem for reduzida, escale `K` junto |
| `H` (9 números) | homografia **chão (cm) → pixel sem distorção**. Medir 4+ marcas no chão com fita métrica e usar `cv2.findHomography`. Normalizar para `H[8] > 0` |
| `bird` | área da vista de cima usada pelo detector (hoje x −100..100, y 10..150) |
| `carro` | `cam_frente`, `entre_eixos`, `bitola`, `largura`, `servo_max` (cm, °) medidos no carro |
| `faixa` | largura da faixa (57 cm) |

Se a calibração mudar, mande `cfg` de novo: a página aceita a qualquer momento.
Logo depois do `cfg`, mande `params` (a lista de ajustes, ver `PROTOCOLO.md`). Os ajustes vivem em RAM; `gravar` copia para a NVS
(`nvs_set_*` + `nvs_commit`), e no boot o P4 lê da NVS.

---

## 4. A cada quadro da detecção: mandar `det`

Ordem sugerida dentro do laço da câmera (30 qps):

1. **Captura** (MIPI-CSI) → imagem crua, com distorção.
2. **Vista de cima** com uma tabela de remapeamento **pré-calculada** (desfaz a lente e a perspectiva de uma vez só).
3. **Limiar "crista"**: o pixel é mais claro que os vizinhos ±7 cm dos dois lados por mais de `delta` e tem pouca saturação.
4. **Janelas deslizantes** → pixels de cada linha → **ajuste** `x = a·y² + b·y + c` (em cm).
5. **Tipo**: perfil ao longo da curva → `continua`, `tracejada` ou `?`. **Confiança `q`** de 0 a 1 (por exemplo, a fração das janelas que acharam pixels).
6. **Nomes**: acha primeiro a C (tracejada); a D é a contínua à direita da C, e a E a contínua à esquerda.
7. **Centro da faixa da direita** = meio entre C e D. Com uma linha só: C + 28,5 cm ou D − 28,5 cm.
8. **Alvo** = ponto do centro a `olhar` cm à frente → `alvo:[x, olhar]`.
9. **Erros**: `err = −centro(0)`; `ang = atan2(centro(10) − centro(0), 10)` em graus.
10. **Servo (pure pursuit)**, medindo a partir do eixo traseiro:
    `α = atan2(x_alvo, olhar + cam_frente)`, `Ld = hypot(x_alvo, olhar + cam_frente)`,
    `δ = atan(2·entre_eixos·sin α / Ld)·kp − kd·d(err)/dt`, limitado a ±`servo_max`.
11. **Rota** (o que o carro planeja fazer, aparece no mini mapa):
    - arco do pure pursuit de `y = −cam_frente` até o alvo, um ponto a cada 10 cm, com `k = 2·sin α / Ld`,
      `frente = sin(k·s)/k`, `lado = (1 − cos(k·s))/k`, `x = lado`, `y = frente − cam_frente`;
    - depois os pontos do centro da faixa, do alvo até onde C e D terminam.
    - No futuro, os desvios de obstáculo entram aqui.
12. **Odometria** `odo:[x, y, ângulo]` do **eixo traseiro**, integrada a cada passo com os encoders:
    `ds = (ds_esq + ds_dir)/2`, `dθ = (ds_dir − ds_esq)/bitola` (ou `ds·tan δ / entre_eixos`),
    `x += ds·cos θ`, `y += ds·sin θ`. Pode derivar com o tempo, e isso não tem problema: o mini mapa só usa os últimos ~2 m.
    Quando o BNO085 entrar, ele corrige o ângulo.
13. **Enviar `det`**. Linhas não achadas ficam **fora** de `L`. Sem nenhuma linha, não mande `alvo`, `err`, `ang` nem `rota`.

Números: 3 algarismos significativos em `a`, `b`; 1 casa decimal em cm; 2 casas em `q`.
Se o envio pelo WebSocket estiver atrasado, **pule** o `det` (o próximo já vem em 33 ms) e nunca trave o laço de controle.

---

## 5. Imagem (só quando a página pede)

A página manda `{"t":"img","v":"foto"}` ou `{"t":"img","v":"filtro"}`:
- `foto`: o JPEG da imagem **crua, com distorção** (a página aplica a mesma distorção às linhas, e por isso elas encaixam).
- `filtro`: a máscara do limiar **em perspectiva** (fundo preto, tinta branca), no mesmo tamanho de `img`.
  Isso é o que a página mostra por padrão.

Formato: mensagem **binária** = 1 byte `0x01` + bytes do JPEG. Taxa de **5 a 10 por segundo**, usando o
**codificador JPEG de hardware** do P4. Se ainda houver uma imagem saindo, descarte a nova.
A imagem tem prioridade **menor** que `det` e `tel`.

---

## 6. O que a página faz com isso (para não duplicar no P4)

- Menu ☰ (ícones vinho quando ligados): **Câmera** (foto × filtro), **Linhas** (E/C/D coloridas por cima da imagem),
  **Caminho previsto** (arco verde que sai do ângulo **atual** do servo, calculado no navegador a partir de `tel.dir`),
  **Mini mapa**.
- **Mini mapa 3D** (canto de baixo à esquerda, redimensionável): carro no centro, faixas brancas à frente, dos lados e até 10 cm atrás.
  As laterais e a parte de trás vêm de um **rastro** que o navegador prende no chão usando `odo`.
  A `rota` aparece como um corredor da largura do carro, que fica **laranja** onde uma roda passaria em cima de uma linha
  (essa conta é do navegador).
- Para projetar as linhas: chão → `H` → pixel sem distorção → modelo fisheye (`K`, `dist`) → pixel na foto.

---

## 7. Como testar

1. No `index.html`, apague a linha `<script src="fonte-simulada.js">`.
2. Grave os arquivos da página no P4 e abra `http://<ip do P4>/` no navegador.
3. Sem câmera ainda? Mande do P4 um `det` fixo, escrito à mão (copie um exemplo do `PROTOCOLO.md`), para ver o desenho aparecer.
4. A `fonte-simulada.js` serve de **referência executável**: ela calcula `det`, `rota`, `odo` e o pure pursuit exatamente
   como o P4 deve fazer (funções `detecta()` e `telemetria()`).
