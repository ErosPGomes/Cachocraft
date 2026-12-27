# Cachocraft

O jogo para quem é apaixonado por cachorro. Você é um cachorro e cuida do seu melhor amigo, o **Paçoca**: brinca, alimenta, conversa e veste os dois com skins de cachorro.

E tem uma regra de ouro: **o que faz mal para um cachorro na vida real também faz mal no jogo.** Comeu chocolate? Perde vida.

> **Versão 3D (mundo de blocos)** na raiz. A versão 2D original continua jogável em [`classico/`](classico/).

Na 3D o mundo **não acaba**: o terreno é gerado conforme você anda, com campos, florestas, pinhais, dunas, montanhas nevadas, rios e cavernas. Perto da casinha há um **lago de verdade**, com píer, peixes e patos. Você cava, constrói e cria itens com receitas próprias, como palha + osso → ração. O motor de blocos nasceu do repositório [animation](https://github.com/ErosPGomes/animation).

**Jogue online:** https://erospgomes.github.io/Cachocraft/

## Como jogar

A versão 3D usa módulos ES, então precisa de um servidor local (a 2D em `classico/` abre direto):

```bash
python -m http.server 8123
```

e acesse http://localhost:8123.

### Controles (versão 3D)

Seguem o padrão dos jogos de bloco, para quem já está acostumado:

| Tecla | Ação |
| --- | --- |
| `WASD` | andar |
| `Espaço` | pular (na água, nadar para cima) |
| `Shift` | agachar (não cai da beirada; na água, mergulhar) |
| `F` | beber água do lago |
| `Ctrl` ou `W` duas vezes | correr |
| Mouse | olhar (clique na tela para travar o ponteiro) |
| Clique esquerdo (segurar) | cavar o bloco / espantar carrapato |
| Clique direito | colocar bloco, usar (torneira, saco, potinhos, veterinário), fazer carinho, dar comida ao cachorro, jogar graveto |
| Clique direito (segurar) | comer ou beber o item da mão |
| Botão do meio | pegar o bloco da mira na barra |
| `E` | inventário e criação |
| `Q` | jogar o item da mão (o cachorro busca) |
| `1`–`9` / rodinha | trocar item da barra |
| `T`, `Enter` ou `/` | conversar com o cachorro (`/casa` e `/lago` levam você até lá) |
| `F5` (ou `V`) | câmera: primeira pessoa, por trás, pela frente |
| `F1` | esconder a interface |
| `C` | guarda-roupa |

No celular: arraste à esquerda para andar, à direita para olhar, toque rápido para usar e segure para cavar. Há botões de pular, agachar, comer, jogar, inventário, chat e câmera.

Gráficos, distância de visão e sensibilidade ficam no botão `?`. No modo automático, o jogo reduz a qualidade sozinho se o computador não der conta.

### Jogar com amigos

Clique em **👥 Jogar com amigos** e crie uma sala, com senha se quiser. Mande o **link** (ou o código de 6 letras): quem abrir entra no seu mundo com o próprio personagem e inventário. Até 4 pessoas.

- O navegador de quem criou a sala controla o mundo e guarda o save. Se ele sair, a sala fecha; o mundo dos convidados não é alterado.
- Na sala, o Paçoca obedece quando é chamado pelo nome ("Paçoca, senta") ou pelos botões, e acompanha quem o chamou por último.
- Para passar a noite, todos precisam deitar no tapete.
- A conexão é direta entre os navegadores (WebRTC), então quem está na sala pode descobrir o IP dos outros: convide só quem você conhece. Um serviço público gratuito (PeerJS) é usado só para os navegadores se encontrarem. Algumas redes bloqueiam esse tipo de conexão.

### Mundo

- **Sem fim**: ande para qualquer lado. A **bússola** no topo mostra a direção e a distância da casa, do lago, do veterinário e do acampamento mais próximo.
- **Lago**: raso na margem e fundo no meio. Você boia, mergulha (de olho no fôlego) e o cachorro nada atrás do graveto e se sacode ao sair. Água de lago mata a sede, mas tira um pouquinho de vida: na vida real ela pode ter giárdia.
- **Água no buraco**: em baixadas, cavar abaixo do nível do lago faz brotar água do lençol freático. Cavar ao lado de água também inunda o buraco.
- **Árvores**: corte a base do tronco e a árvore inteira cai. Areia e cascalho sem apoio também caem.
- **Ossos**: quanto mais fundo, mais fósseis de osso na pedra. Cavernas são um atalho.
- **Noite**: saem carrapatos gigantes que pulam atrás de você e do cachorro, mas eles fogem da luz. A casinha e as **lanternas** são zonas seguras; dormir no tapete de pelo passa a noite.
- **Kits de poder**: aparecem no campo, marcados por um facho de luz. Vão para o inventário e você usa quando quiser (clique direito): **voo** (45 s), **super força** (60 s), **cura** (20 s, para você e o cachorro) e **visão noturna** (120 s).
- **Objetivos**: onze metas curtas apresentam o jogo e dão ossinhos.
- **Skins**: no guarda-roupa, escolha jogar como **cachorro** ou como **humano** (tutora, tutor de boné, passeador, veterinária, jardineiro).

Os controles da versão 2D estão na própria tela de `classico/`.

## Receitas

| Ingredientes | Resultado |
| --- | --- |
| 1 tronco | 4 tábuas |
| 1 tábua | 4 gravetos |
| 4 capim | 1 fardo de palha |
| 1 palha + 1 osso | 3 rações |
| 1 osso + 1 cenoura | 2 petiscos |
| 4 rações | 1 bloco de ração |
| 4 ossos | 1 bloco de osso |
| 2 areia | 1 vidro |
| 2 argila (do fundo do lago) | 4 telhas |
| 2 terra + 1 areia | 4 telhas |
| 1 vidro + 2 gravetos | 2 lanternas |
| 2 pedregulho + 1 areia | 4 paredes brancas |
| 1 palha + 1 flor vermelha | 2 tapetes de pelo |
| 10 tábuas + 6 telhas | kit casinha de cachorro (monta a casinha na sua frente) |

Ossos saem dos fósseis escondidos na pedra; gravetos e maçãs caem das folhas.

## O que dá pra fazer

- **Buscar graveto**: quebre folhas ou crie gravetos com tábuas e jogue (clique direito). O Paçoca busca e traz de volta.
- **Potinho de água**: pegue a jarra na torneira e encha o potinho azul.
- **Ração de osso e palha**: pegue uma porção no saco e encha o potinho vermelho.
- **Conversar**: o Paçoca entende quase como gente. Dê comandos ("senta", "deita", "dá a pata", "vem", "fica", "me segue", "busca", "larga!"), pergunte como ele está, se pode comer alguma coisa, mude o nome dele ("seu nome agora é Thor") ou diga o seu ("meu nome é Ana").
- **Ele aprende**: se você ensinar que algo faz mal (perguntando no chat ou mandando ele largar), ele passa a recusar aquela comida.
- **Guarda-roupa**: pelagens (Caramelo, Dálmata, Husky, Beagle, Salsicha, Pug...), coleiras e acessórios (bandana, laço, óculos, chapéu, coroa...), para você e para o Paçoca. Compre com **ossinhos** ganhos brincando.
- **Veterinário**: cura você e o Paçoca.

## Comida

| Pode comer | Faz mal (dá dano) |
| --- | --- |
| Ração de osso e palha | Chocolate (teobromina) |
| Petisco natural | Uva (rins) |
| Cenoura | Cebola (anemia) |
| Maçã sem sementes | Biscoito recheado (açúcar, gordura) |
| | Café (cafeína) |
| | Abacate (persina) |
| | Chiclete com xilitol (hipoglicemia) |

## Estrutura

```
index.html            página e interface (versão 3D)
css/style.css         estilos
js/game.js            entrada: liga os módulos e define a ordem do quadro
js/scene.js           WebGL, câmera e qualidade
js/input.js           teclado, mouse e toque
js/interact.js        câmera, mira, cavar, colocar, usar
js/goals.js           objetivos
js/powers.js          poderes temporários dos kits
js/world/             mundo infinito
  blocks.js             registro de blocos (ids são gravados nos saves: só acrescente no fim)
  worldgen.js           relevo, lago, biomas, cavernas, árvores e construções
  mesher.js             luz propagada e malha de cada pedaço
  worker.js             roda geração e malha fora da thread principal
  world.js              carrega/descarta pedaços, edição, raycast e física
  storage.js            salva só os blocos alterados, por pedaço
js/render/            texturas procedurais, céu, água, materiais, partículas e pós-processamento
js/models/            cachorro e humano em blocos, itens, peixes e patos
js/entities/          jogador, Paçoca, carrapatos, peixes, patos e itens soltos
js/ui/                HUD, barra, janelas e chat
js/shared/            matemática, estado salvo, inventário, catálogos e som
js/net/               salas: protocolo validado, conexão, sincronização e outros jogadores
js/vendor/            Three.js r160 e PeerJS 1.5.5
tests/                testes (Node 22.7+, sem dependências): npm test
classico/             backup jogável da versão 2D original
```

O progresso (posição, ossinhos, skins, nomes, objetivos, o que o Paçoca aprendeu e tudo o que você construiu) fica salvo no navegador. Mundos da versão anterior são convertidos sozinhos na primeira vez; construções são mantidas e o save original não é apagado.
