# Conexões (fiação)

Este documento mostra **quais fios ligam em quais pinos** e explica o porquê de cada um.
Ele cresce junto com o robô: cada peça nova que chegar ganha uma seção própria em
[Conexões por peça](#conexões-por-peça), e o [Mapa de pinos do P4](#mapa-de-pinos-do-p4) é atualizado.

Os apelidos (`P4`, `display`, `cam`, `ponte h`...) são os mesmos da [lista de peças](PECAS.md).

> ⚠️ **Regra de ouro:** sempre monte e mexa nos fios com tudo **desligado** (USB e bateria fora).
> Confira duas vezes o **3V3** e o **GND** antes de ligar: invertidos, eles podem queimar o display.

## Visão geral

O que está ligado hoje (linhas cheias) e o que vem depois (linhas tracejadas):

```mermaid
flowchart LR
    USB["USB-C do MacBook<br/>(alimenta e programa)"] --> P4["P4<br/>FireBeetle 2 ESP32-P4"]
    CAM["cam<br/>OV5647 120°"] -- "cabo flat (MIPI-CSI)" --> P4
    P4 -- "SPI: 6 fios + 3V3 + GND" --> DISP["display<br/>ST7789V"]

    BAT["bateria 3S"] -.-> BUCK["buck 12V→5V"]
    BUCK -.-> P4
    BAT -.-> PH["ponte h ZK-5AD"]
    P4 -.->|"4 fios PWM"| PH
    PH -.-> MOT["motores + encoders"]
    MOT -.->|"4 fios encoder"| P4
    P4 -.->|"1 fio PWM"| SERVO["servo MG996R"]
    P4 -.->|"I2C (opcional)"| IMU["imu BNO085"]
```

## Mapa de pinos do P4

Este é o "mapa da mina": **uma linha por pino**. Antes de ligar qualquer peça nova, olhe aqui para
escolher um pino que esteja livre, e depois atualize a tabela.

O FireBeetle 2 ESP32-P4 tem duas fileiras de pinos (visto de cima, com o USB-C para cima):

- **Fileira da esquerda (18 pinos):** RST, 3V3, NC, GND, NC, 28, 29, 30, 8, 7, 48, 49, 50, 52, 4, 5, 37, 38
- **Fileira da direita (14 pinos):** VCC, 3V3, GND, 32, 33, 51, 23, 22, 21, 20, 36, 35, 34, 31

Os números são o **GPIO** (é o número que vai no código). `NC` = não conectado, não use.

Legenda: ✅ em uso · 🔒 reservado para peça futura · ⛔ evitar · ⬜ livre

| Pino | Fileira | Status | Ligado em | Observação |
|---|---|---|---|---|
| 3V3 | esq. e dir. | ✅ | display VCC | Saída de 3,3 V do P4 |
| GND | esq. e dir. | ✅ | display GND | Terra comum (todas as peças vão ter GND ligado aqui) |
| VCC | dir. | 🔒 | futuro: 5 V do buck | Entrada de 5 V da placa. **Nunca ligue 12 V aqui** |
| RST | esq. | ⛔ | — | Reinicia a placa se for ligado ao GND |
| GPIO28 | esq. | ✅ | display SCL (clock) | SCK do SPI da placa |
| GPIO29 | esq. | ✅ | display SDA (dados) | MOSI do SPI da placa |
| GPIO30 | esq. | ⬜ | — | MISO do SPI: só seria usado para ler o touch, que não vamos usar |
| GPIO48 | esq. | ✅ | display RES | Reset do display |
| GPIO49 | esq. | ✅ | display DC | Comando ou dado |
| GPIO50 | esq. | ✅ | display CS | Seleciona o display |
| GPIO52 | esq. | ✅ | display BLK | Luz de fundo |
| GPIO8 | esq. | 🔒 | futuro: imu SCL | I2C padrão da placa (SCL). Deixar livre |
| GPIO7 | esq. | 🔒 | futuro: imu SDA | I2C padrão da placa (SDA). Deixar livre |
| GPIO4 | esq. | 🔒 | futuro: encoder direito A | *Sugestão* |
| GPIO5 | esq. | 🔒 | futuro: encoder direito B | *Sugestão* |
| GPIO37 | esq. | ⛔ | — | TX da serial e pino de boot (*strapping*) |
| GPIO38 | esq. | ⛔ | — | RX da serial e pino de boot (*strapping*) |
| GPIO32 | dir. | 🔒 | futuro: ponte h IN1 | *Sugestão* |
| GPIO33 | dir. | 🔒 | futuro: ponte h IN2 | *Sugestão* |
| GPIO51 | dir. | 🔒 | futuro: ponte h IN3 | *Sugestão* |
| GPIO22 | dir. | 🔒 | futuro: ponte h IN4 | *Sugestão* |
| GPIO23 | dir. | 🔒 | futuro: medir tensão da bateria | *Sugestão*: é um pino com ADC (lê tensão) |
| GPIO21 | dir. | 🔒 | futuro: encoder esquerdo A | *Sugestão* |
| GPIO20 | dir. | 🔒 | futuro: encoder esquerdo B | *Sugestão* |
| GPIO31 | dir. | 🔒 | futuro: servo | *Sugestão* |
| GPIO34 | dir. | ⛔ | — | Pino de boot (*strapping*) |
| GPIO35 | dir. | ⛔ | — | Pino de boot e botão BOOT da placa |
| GPIO36 | dir. | ⛔ | — | Pino de boot (*strapping*) |

**Pinos que a placa já usa por dentro** (não aparecem nas fileiras, só para saber):
LED da placa = GPIO3, microfone = GPIO9 e GPIO12, cartão microSD = GPIO39 a 45,
chip de Wi-Fi ESP32-C6 = GPIO6, 14 a 19 e 54. A memória flash, a PSRAM e os conectores
MIPI (câmera e tela DSI) usam pinos próprios, que não são GPIO.

<details>
<summary>Por que evitar os pinos de boot (<i>strapping</i>)?</summary>

Quando o P4 liga, ele "lê" os pinos 34 a 38 por um instante para decidir **como iniciar**
(rodar o seu programa ou entrar no modo de gravação). Se uma peça estiver puxando um desses pinos
para cima ou para baixo bem nessa hora, a placa pode não iniciar o programa. Por isso só usamos
esses pinos em último caso. O 37 e o 38 ainda são a porta serial, útil para depuração.
</details>

## Conexões por peça

### 1. P4 + display (ST7789V, SPI)

Status: 🟡 peças aguardando chegar · montagem ainda não testada

![Diagrama de ligação do P4 com o display](docs/img/p4-display.svg)

#### Tabela de ligação

| Fio | Pino do display | Também pode estar escrito | Pino do P4 | Cor sugerida |
|---|---|---|---|---|
| 1 | GND | G | GND | preto |
| 2 | VCC | VIN, 3V3 | 3V3 | vermelho |
| 3 | SCL | SCK, CLK | GPIO28 | amarelo |
| 4 | SDA | MOSI, SDI, DIN | GPIO29 | azul |
| 5 | RES | RST, RESET | GPIO48 | roxo |
| 6 | DC | RS, A0 | GPIO49 | verde |
| 7 | CS | — | GPIO50 | laranja |
| 8 | BLK | BL, LED | GPIO52 | cinza |
| — | SDO / MISO | — | **não ligar** | — |
| — | T_CLK, T_CS, T_DIN, T_DO, T_IRQ (touch) | — | **não ligar** | — |

> **Guie-se pelo nome impresso no display, não pela posição.** Cada fabricante coloca os pinos numa ordem
> diferente. O desenho acima usa a ordem mais comum dos displays pequenos (GND, VCC, SCL, SDA, RES, DC, CS, BLK).
>
> *Palpite a confirmar:* não consegui abrir o anúncio da Shopee para ver o modelo exato (tamanho e número de pinos).
> Quando o display chegar, confira os nomes na plaquinha. Se algum nome não estiver na tabela, me mande uma foto.

#### O que cada fio faz

O display conversa com o P4 por **SPI**, um "idioma" em que o P4 manda bits um atrás do outro, bem rápido,
seguindo o ritmo de um relógio. Para isso precisamos de alguns fios:

1. **GND (terra):** é a referência do "zero volt". Sem um GND em comum, o P4 e o display não concordam
   sobre o que é 0 e o que é 1, e nada funciona. *Regra:* toda peça ligada ao P4 precisa do GND junto.
2. **VCC → 3V3 (alimentação):** dá energia ao display. Usamos o **3,3 V** do P4 porque os sinais do P4
   também são de 3,3 V; assim fica tudo no mesmo nível e não tem risco de mandar 5 V para o P4.
3. **SCL → GPIO28 (relógio):** a cada "tique" desse fio, o display lê um bit. Apesar do nome SCL, aqui **não é I2C**:
   é o clock do SPI (muitos displays baratos usam esses nomes, o que confunde).
4. **SDA → GPIO29 (dados):** por aqui passam os bits da imagem e dos comandos, do P4 para o display.
   Também não é I2C, é o MOSI do SPI ("saída do mestre, entrada do escravo").
5. **RES → GPIO48 (reset):** quando o P4 coloca esse fio em 0 por um instante, o display reinicia.
   O programa faz isso ao ligar, para começar sempre de um estado conhecido.
6. **DC → GPIO49 (dado ou comando):** avisa ao display como interpretar os bits que estão chegando.
   Em 0, é um **comando** ("vou desenhar nesta área"); em 1, é um **dado** (as cores dos pixels).
7. **CS → GPIO50 (seleção):** em 0, o display "presta atenção" no SPI; em 1, ele ignora.
   Isso permite, no futuro, pendurar outras peças SPI nos mesmos fios 28 e 29.
8. **BLK → GPIO52 (luz de fundo):** acende a luz atrás da tela. Ligado a um GPIO, dá para apagar a tela
   ou regular o brilho por PWM (economiza bateria na pista).

Por que esses pinos?

- **28 e 29** estão marcados na placa como SCK e MO (MOSI): é o SPI "oficial" da placa.
- **48, 49, 50 e 52** ficam logo abaixo, na mesma fileira, então os fios ficam curtos e organizados.
- Deixamos de fora os pinos de **boot** (34 a 38), o **I2C** (7 e 8, reservados para o IMU)
  e a fileira da direita quase inteira, que fica para motores, encoders, servo e bateria.

#### Variações comuns do display

- **Display de 7 pinos, sem CS** (comum no de 1,3" 240×240): ligue os outros 7 normalmente e deixe o
  GPIO50 livre. No código, coloque o CS como `-1`. Esse modelo costuma precisar do SPI em modo 3
  (a biblioteca resolve com uma opção).
- **Sem pino BLK:** a luz de fundo fica sempre acesa. O GPIO52 fica livre.
- **Quer economizar um pino?** O BLK pode ir direto no 3V3 (luz sempre acesa) em vez do GPIO52.

#### Pinos no código

Quando chegarmos na parte de programação, estes são os números que vão no código:

```cpp
// display ST7789V (SPI)
#define TFT_SCLK 28   // SCL
#define TFT_MOSI 29   // SDA
#define TFT_RST  48   // RES
#define TFT_DC   49   // DC
#define TFT_CS   50   // CS  (use -1 se o seu display não tiver CS)
#define TFT_BL   52   // BLK (luz de fundo)
```

#### Checklist de montagem

- [ ] Display chegou: conferir os nomes dos pinos na placa e atualizar a tabela se forem diferentes
- [ ] Ligar os 8 fios com tudo desligado (jumpers fêmea-fêmea servem para o primeiro teste)
- [ ] Conferir 3V3 e GND com calma antes de ligar o USB
- [ ] Ligar o USB e ver a luz de fundo acender
- [ ] Rodar um programa de teste que pinta a tela de uma cor
- [ ] Marcar o display como 🟢 testado na [lista de peças](PECAS.md)

### 2. Câmera OV5647 (`cam`)

A câmera usa o **cabo flat** no conector **CSI** do P4 (MIPI-CSI). Esse conector tem pinos próprios,
então a câmera **não ocupa nenhum GPIO**.

- O lado com os contatos metálicos do cabo precisa ficar virado para os contatos do conector.
  Levante a trava do conector, encaixe o cabo reto até o fim e abaixe a trava.
- *A confirmar quando chegar:* se o cabo que vem com a câmera tem a mesma largura e número de vias do conector
  CSI do P4 (item já anotado em "Provavelmente vai precisar depois" na [lista de peças](PECAS.md)).

### Próximas peças

Quando uma peça nova chegar, copie este modelo e preencha:

```markdown
### N. P4 + <peça>

Status: ...

![Diagrama](docs/img/p4-<peca>.svg)

| Fio | Pino da peça | Pino do P4 | Cor sugerida |
|---|---|---|---|

#### O que cada fio faz
...
```

Depois, troque os 🔒 do [Mapa de pinos do P4](#mapa-de-pinos-do-p4) para ✅.

Reserva atual (são **sugestões**, podem mudar quando estudarmos cada peça):

- **Ponte H ZK-5AD:** 4 fios de controle (IN1 a IN4) nos GPIO32, 33, 51 e 22.
  A ponte H recebe a energia da bateria direto; o P4 só manda os sinais.
- **Encoders dos motores:** 2 fios por motor (A e B). Esquerdo nos GPIO21 e 20, direito nos GPIO4 e 5.
  *Cuidado futuro:* alimentar os encoders com 3,3 V, para o sinal deles não passar de 3,3 V no P4.
- **Servo MG996R:** 1 fio de sinal no GPIO31. A energia dele vem de um buck de 5 V separado, não do P4.
- **Medir a bateria:** um divisor de tensão (dois resistores) no GPIO23.
- **IMU BNO085 (opcional):** I2C nos GPIO7 (SDA) e GPIO8 (SCL).

## Fontes

- Pinagem e pinos internos do P4: [wiki da DFRobot, FireBeetle 2 ESP32-P4 (DFR1172)](https://wiki.dfrobot.com/dfr1172/)
  e o [diagrama da placa](https://dfimg.dfrobot.com/5d57611a3416442fa39bffca/wiki/9268fb05b6e55eff2f19c1124910e72a_0x0.png.webp)
- Pinos de boot (*strapping*) do ESP32-P4: [Espressif, Schematic Checklist do ESP32-P4](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32p4/schematic-checklist-esp32p4.html)
