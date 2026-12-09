# B-17 Gunner 1944

Abra [index.html](index.html) diretamente no navegador para jogar offline. O arquivo contém os seis modelos externos do pacote v7 e o interior auxiliar do B‑17G. O hangar oferece rotação por arrasto, zoom pela roda e modo CRT. A missão começa a 5.150 m com o B‑17G do jogador à frente de um B‑24J e outro B‑17G. A escolta reúne um P‑51D e um Spitfire F Mk IX.

| Ação | Controles |
|---|---|
| Mirar | Mouse com ou sem Pointer Lock, WASD, setas, arrasto no toque, analógico esquerdo |
| Disparar | Clique, Espaço, botão de toque, RT ou LT |
| Trocar de posto | Clique ou toque no painel do posto ou use 1–6 para assumir. Q, botão de toque ou A/B/X/Y fazem a transferência em sequência |
| Ajustar a distância da mira Sperry | Roda do mouse ou teclas `[` e `]` |
| Demo IA | A no hangar ou na tela de fim de missão, botão do hangar ou 20 s de inatividade com o hangar visível |
| Voltar ao hangar | H ou botão de fim de missão |

Na cintura, o artilheiro pode olhar ao longo da fuselagem entre o batente lateral de 20° e o comando de troca de 58°. O batente inferior do modelo limita a depressão a 13° para manter o cano acima do peitoril. O campo livre do cano é verificado antes de cada disparo. Um projétil que sai da janela pode atingir o avião. Os recortes do jogo ficam em **Z de +0,05 a +1,25 m em boreste** e **−1,15 a +0,05 m em bombordo**. O par de GLBs mantém a origem comum do pacote. O datum longitudinal da cabine é **Z jogo = 3,80 m − Z GLB**, com +Z em direção ao nariz.

O botão **PT/EN** muda o idioma do hangar, do HUD, da tela de fim de missão e das legendas de rádio. **VOZ** habilita a fala em inglês. Todas as falas usam gravações neurais embutidas e passam por um filtro de rádio de 350 a 3.200 Hz com compressão e saturação. Os contatos informam o modelo, a direção e a altitude, com quantidade nos chamados inimigos. A direção alterna entre posição de relógio, graus relativos ao nariz e termos como boreste e bombordo. O intercomunicador mantém estática e estalos quando a fala está desligada ou indisponível. Dependendo da política de reprodução do navegador, o áudio da demo automática começa após uma interação.

O radar fica orientado pela proa do B‑17, no centro. Os anéis mostram distâncias horizontais até 1 km. A haste de cada contato sobe ou desce conforme sua altitude relativa. Perto do nível da formação, a escala vertical é cerca de quatro vezes maior que a anterior. Diferenças grandes são comprimidas para manter os contatos no painel. Losangos, chevrons e silhuetas de asas distinguem inimigos, caças aliados e bombardeiros aliados.

As câmeras usam um campo de visão vertical de 50° por padrão, e os modelos mantêm a escala em metros. Na demo, os seis painéis têm o mesmo tamanho. Durante o jogo, o posto do jogador ganha a maior visão e os outros cinco ficam visíveis em painéis menores. Cada posto, inclusive os da IA, tem zoom independente de até 3,5× quando um contato visível está perto de sua retícula e a até 550 m. A entrada e a saída levam 300 ms. Os inimigos ficam em laranja ou vermelho a qualquer distância, mudando para vermelho na aproximação. As silhuetas dos aliados à distância ficam azuis.

Cada posto aquece ao disparar e esfria de forma independente, inclusive durante a travessia. O fogo contínuo provoca superaquecimento após cerca de 5,3 s. A arma volta a disparar quando o calor chega a 38%, após cerca de 6 s. O aviso em inglês está embutido no jogo, e com **VOZ: DESL.** o alarme usa um sinal sonoro. Cada painel mostra o calor do posto.

Uma pane pode ocorrer ao tentar disparar, com probabilidade maior quando a Browning está quente. Para liberar a arma, solte o gatilho no posto afetado, atravesse até o outro posto e volte. A pane vem com um aviso de voz em inglês, também disponível offline, e não consome munição. O resfriamento continua durante a travessia, e a trava térmica ainda se aplica se a arma estiver quente ao voltar.

A cada disparo, a cinta avança um elo até a entrada da Browning. Os estojos vazios são ejetados da arma ativa, giram e quicam no piso da cabine. Disparos bloqueados e panes não avançam a cinta nem ejetam estojos.

## Armamento defensivo do B‑17G

O B‑17G tinha três torres motorizadas e um posto duplo na cauda. Cada um desses postos levava duas metralhadoras Browning calibre .50. [Manual de operação do B‑17G](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001+Attcacment+17+B-17G+Flight+Operating+Instructions_Redacted-Rel.pdf&ID=9896865#page=11)

| Posto | Localização e operação |
|---|---|
| **Torre de queixo Bendix** | Ficava sob o nariz envidraçado. O bombardeador apontava a torre remotamente de dentro do nariz, com as armas voltadas para a defesa frontal. [História do armamento da USAAF](https://www.ibiblio.org/hyperwar/AAF/AAFHS/AAFHS-6.pdf#page=122) |
| **Torre dorsal Sperry** | Ficava sob uma cúpula transparente logo atrás da cabine dos pilotos. O mecânico de voo operava a torre de dentro dela, cobrindo o céu acima do avião. [Museu da Força Aérea dos EUA](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Air Mobility Command Museum](https://www.amcmuseum.org/at-the-museum/aircraft/b-17g-flying-fortress/) |
| **Torre esférica ventral Sperry** | Ficava sob a fuselagem, atrás do compartimento de bombas. O artilheiro ficava encolhido dentro da esfera, entre as duas armas, e girava com ela para cobrir o céu abaixo. [Fotos do interior do B‑17G 44‑83690](https://hangarthirteen.org/visiting-the-museum-of-aviation/) |
| **Posto de cauda** | O artilheiro ficava ajoelhado num compartimento estreito na extremidade traseira. Os primeiros B‑17G usavam a montagem compacta conhecida como *stinger*. A instalação Cheyenne, introduzida mais tarde, ampliou o campo de tiro e trouxe uma mira reflexiva. [390th Memorial Museum](https://www.390th.org/exhibit/tail-turret/) · [Variantes de produção do B‑17](https://en.wikipedia.org/wiki/List_of_Boeing_B-17_Flying_Fortress_variants) |

Os postos simples de mira manual incluíam duas armas nas laterais do nariz (*cheek guns*), duas na cintura e, em algumas aeronaves, uma na sala de rádio voltada para cima. Com todos esses postos equipados, o total era de 13 metralhadoras. [Manual de operação do B‑17G](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001+Attcacment+17+B-17G+Flight+Operating+Instructions_Redacted-Rel.pdf&ID=9896865#page=11)

### Física no jogo

Os postos de cintura e a montagem Cheyenne são apontados à mão. A dupla de cauda usa uma mira reflexiva N‑8 com um círculo e um ponto central. A moldura do visor inclui uma proteção inferior e o corpo da óptica tem a cobertura do refletor acima do vidro. Os limites de 30° na horizontal e 25° na vertical são aproximações de jogo. As duas armas compartilham calor e pane. [Fotografia de época da Cheyenne](https://hangarthirteen.org/update-2026-11-4/) · [Catálogo de armamento de 1944, mira N‑8](https://legacy.maritime.org/doc/pdf/Index-of-Aeronautical-Equipment-5-Armament-1944.pdf#page=179)

A torre de queixo Bendix é operada remotamente da posição do bombardeador. A mira N‑6 fica suspensa do teto e exibe dois círculos. O comando fica em um braço separado à direita. A carenagem arredondada gira com as Brownings, com capas sobre as fendas dos canos. As bocas ficam a 38,1 cm uma da outra. O jogo usa os limites descritos no manual, de 86° para cada lado e de 46° abaixo a 26° acima da horizontal. A modelagem do visor e das capas é simplificada. As duas armas compartilham calor e pane. [Manual da Bendix Model D](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=7)

A **Sperry dorsal A‑1A** tem cúpula envidraçada e mira K‑3. A **Sperry ventral A‑2A** tem esfera de **44 polegadas (1,12 m)**, visor redondo, mira K‑4 e apoios para os pés. As duas giram 360° em azimute. A dorsal mira do horizonte até 85° acima, e a ventral, do horizonte até 90° abaixo. As retículas Sperry mostram a linha horizontal e as duas barras ajustáveis que enquadravam o alvo. A distância ajusta a abertura das barras para uma envergadura de referência de 10 m. O jogo mantém a deflexão manual. [Sperry A‑1A no Museu da Força Aérea dos EUA](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Manual da Sperry ventral, fig. 36](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45G-1-Handbook-for-Sperry-Lower-Ball-Turrets-A-2-A-2A-A-13.pdf#page=34) · [Manual das miras K‑3 e K‑4](https://hangarthirteen.org/wp-content/uploads/2020/08/11-35A-1-Operation-Service-Instructions-for-K-3-K-4.pdf#page=16)

A missão mostra as seis câmeras ao mesmo tempo. Clique ou toque em um painel ou pressione **1–6** para assumir imediatamente o posto indicado. Os painéis mostram **1** boreste, **2** Bendix, **3** bombordo, **4** Sperry dorsal, **5** Cheyenne de cauda e **6** Sperry ventral. O posto anterior volta ao controle da IA, que comanda todos os postos na demo. Cada posto tem seu próprio estoque de 600 cartuchos, calor e pane. Use **Q**, o botão de troca na tela ou os botões frontais do controle para a transferência sequencial, com prioridade para voltar ao posto com pane. Essa transferência leva **2 segundos** entre os postos de cintura ou **1 segundo** com fade nas demais trocas. Os desenhos em planta e perfil no HUD destacam o posto do jogador.

Cada posto da IA escolhe seu próprio alvo. A escolha considera o alcance, os limites de giro e elevação, a linha de tiro e quanto a arma precisa girar. Um contato mais distante com tiro livre pode ter prioridade sobre um contato mais próximo.

Cada projétil parte da boca do cano e herda a velocidade da aeronave, incluindo a componente vertical e o movimento do cano durante a rotação do avião. A atitude do avião orienta o disparo. Gravidade e arrasto quadrático, calculado com a densidade do ar ao longo da trajetória, afetam os projéteis de todos os lados. Os acertos defensivos além de **550 m** causam progressivamente menos dano e continuam pontuando. A demo inicia rajadas dentro dessa distância, próxima das 600 jardas empregadas no treinamento da USAAF. [História do treinamento de artilheiros da USAAF](https://www.ibiblio.org/hyperwar/AAF/AAFHS/AAFHS-31/AAFHS-31-4.html)

### Referências visuais dos postos

A [galeria de referências visuais](docs/turret-references.html) reúne 13 imagens ampliáveis das Brownings de cintura e das torres Bendix, Cheyenne e Sperry dorsal e ventral. O arquivo abre offline e inclui créditos e links para as fontes.

| Posto | Vídeos e documentação |
|---|---|
| **Cintura** | Filme de instrução da USAAF. O aro metálico aparece aos **5:16**, e a demonstração de deflexão começa aos **11:34**. [*Position Firing*, National Archives](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=316s) · [Trecho de deflexão](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=694s) |
| **Bendix de nariz** | O tour moderno do *Sentimental Journey* mostra o compartimento do bombardeador aos **16:38**. O manual de época inclui uma vista em corte, e o anuário de 1944 mostra a torre em voo. [Tour no YouTube](https://www.youtube.com/watch?v=RjIdlCpm3g0&t=998s) · [Corte do manual da Bendix](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=5) · [Fotografia no anuário de 1944](https://www.aviation-history.com/acyb/1944/ACYB1944.pdf#page=32) |
| **Cheyenne de cauda** | Aos **30:45**, o tour do *Sentimental Journey* mostra o posto inoperante. A fotografia de época e o catálogo da mira complementam a vista interna. [Tour no YouTube](https://www.youtube.com/watch?v=RjIdlCpm3g0&t=1845s) · [Fotografia de época](https://hangarthirteen.org/update-2026-11-4/) · [Catálogo da mira N‑8, 1944](https://legacy.maritime.org/doc/pdf/Index-of-Aeronautical-Equipment-5-Armament-1944.pdf#page=179) |
| **Sperry dorsal** | O filme oficial **TF 1‑817** mostra a torre em bancada e instalada no B‑17. A análise moderna detalha o posto e a mira K‑3. [Filme no acervo do Australian War Memorial](https://www.awm.gov.au/collection/F02315) · [Análise no YouTube](https://www.youtube.com/watch?v=EhgZ8Uc9Udo) |
| **Sperry ventral** | A demonstração moderna chega à operação dentro da esfera aos **4:48**. O veterano John Day também descreve o posto sob um B‑17. [Interior da torre, 4:48](https://www.youtube.com/watch?v=MUUF_LPeTfs&t=288s) · [Depoimento de John Day](https://www.youtube.com/watch?v=yF-JDlb4KaQ) |

### Plantas, fotografias e modelos em escala

Para detalhar o interior do pacote v7, use os desenhos de fábrica para dimensões e posições, as fotografias de época para os acessórios e as vistas explodidas de kits para entender a relação entre as peças.

As vistas em corte mostram a estrutura interna ao omitir partes do revestimento na ilustração. No jogo, as cavernas e longarinas seguem o contorno interno da fuselagem e ficam sob o revestimento, com aberturas apenas onde o avião as tem.

| Conjunto | Referências para modelagem |
|---|---|
| **Fuselagem e interior** | O corte lateral identifica compartimentos e estações. A vista em três projeções ajuda a conferir o contorno externo. A AirCorps Library indexa os desenhos Boeing por número de peça e cataloga o manual de montagem e manutenção de agosto de 1944. O acervo completo exige assinatura. [Corte lateral do B‑17G, NPS](https://npgallery.nps.gov/GetAsset/9a653f1e-3955-4a62-8a33-57bb87e400cf/#page=21) · [Vista em três projeções, NTSB, fig. 3](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001_+ADS-B_Study_C-Rel.pdf&ID=11431616#page=28) · [Arquivo de desenhos Boeing](https://app.aircorpslibrary.com/aircraft/b-17) · [Manual AN 01‑20EG‑2](https://app.aircorpslibrary.com/document/viewer/emb17g0120eg2) |
| **Bendix A‑16** | O corte de época mostra a carenagem sob o piso, a mira N‑6 suspensa e o comando separado. A foto de fábrica mostra a união da montagem com o nariz, e as fotos do comando preservado ajudam a detalhar o manche. [Corte do manual da Bendix](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=5) · [Foto de instalação da Boeing](https://secure.boeingimages.com/archive/Installation-of-B-17G-Flying-Fortress-Chin-Turret-2F3XC5B7M_Q.html) · [Fotos do comando](https://hangarthirteen.org/a-visit-to-fred-bieser/) |
| **Sperry dorsal A‑1A** | A torre original do museu documenta a armação da cúpula e o suporte. Os manuais mostram o conjunto abaixo da cúpula e o corpo da mira K‑3. [Torre no Museu da Força Aérea dos EUA](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Desenhos Sperry da torre superior](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45C-1-Handbook-for-Sperry-Turrets-Pt-1-Upper-Turret.pdf#page=8) · [Manual das miras K‑3 e K‑4](https://hangarthirteen.org/wp-content/uploads/2020/08/11-35A-1-Operation-Service-Instructions-for-K-3-K-4.pdf#page=15) |
| **Sperry ventral A‑2A** | O manual de 1944 e as fotos do B‑17G 44‑83690 mostram as divisões do vidro, a escotilha, a suspensão, o assento e os pedais. Os desenhos comparativos A‑2/A‑2A ajudam a distinguir as tampas laterais e a instalação de oxigênio. [Manual Sperry de 1944](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45G-1-Handbook-for-Sperry-Lower-Ball-Turrets-A-2-A-2A-A-13.pdf#page=6) · [Fotos do interior do 44‑83690](https://hangarthirteen.org/visiting-the-museum-of-aviation/) · [Comparação A‑2/A‑2A](https://hangarthirteen.org/odds-ends-16/) |
| **Cheyenne** | As fotos da instalação em 1944 e do interior de época mostram a carenagem, os vidros e a blindagem. A torre restaurada permite conferir o assento e o espaço disponível para o artilheiro. [Fotos do centro de modificações de Cheyenne, 1944](https://www.warbirdinformationexchange.org/phpBB3/viewtopic.php?f=3&t=70794) · [Foto de época do interior](https://hangarthirteen.org/update-2026-11-4/) · [Torre restaurada no 390th Memorial Museum](https://www.390th.org/exhibit/tail-turret/) |

- **HK Models 1:32, B‑17G de produção tardia, kit 01E030.** O manual disponível na página do fabricante inclui a cauda Cheyenne. A montagem fotografada pelo IPMS vai do anel da torre ventral até a cauda. As instruções da Eduard ajudam a localizar os acessórios do nariz e da cintura. [Kit e manual HK Models](https://www.hk-models.com/hkm/shop/wwii/1-32-scale/b-17g-flying-fortress-late-production-01e030/) · [Montagem fotografada pelo IPMS](https://reviews.ipmsusa.org/review/b-17g-waist-interior-and-fuselage-assembly) · [Interior do nariz, Eduard](https://www.eduard.com/eduard/photo-etched-parts/photo-etched-set/aircraft/1-48/b-17g-nose-interior-1-48-1.html) · [Interior da cintura, Eduard](https://www.eduard.com/out/media/32780.pdf)
- **Cheyenne artesanal 1:20 e protótipos impressos.** A galeria de Martin Foster mostra o assento, a mira e os acessórios antes da montagem da carenagem. A Hangar Thirteen publicou fotos de modelos impressos a partir de digitalizações de uma Sperry ventral e da base de uma dorsal. O artigo documenta os modelos impressos. [Galeria de Martin Foster](https://craftsmanshipmuseum.com/artisan/martin-foster-2/martin-foster-photos/) · [Modelos derivados de digitalizações](https://hangarthirteen.org/odds-ends-16/)

O 44‑83690 serve de referência fotográfica para a A‑2A. Seu registro de restauração identifica a Bendix exposta como uma réplica em fibra de vidro, por isso a foto de época da Boeing orienta o exterior do nariz. A comparação da Hangar Thirteen entre a aeronave e os kits ajuda a conferir as proporções e os detalhes antes de aplicá-los ao modelo do jogo. [Registro de restauração do 44‑83690](https://npgallery.nps.gov/GetAsset/9a653f1e-3955-4a62-8a33-57bb87e400cf/#page=7) · [Comparação entre kit e aeronave](https://hangarthirteen.org/monograms-1-48-b-17g-plastic-vs-reality/)

O modelo inclui reforços e apoios no compartimento do nariz, cabeamento e painéis no compartimento de rádio, manoplas e articulações na Bendix, um assento tipo selim e apoios para os pés na Cheyenne, plataforma e caixas na Sperry dorsal e suspensão, assento e pedais na ventral. As dimensões desses detalhes foram ajustadas à geometria do pacote v7.

A cúpula dorsal usa faixas longitudinais em torno das fendas dos canos e um anel de montagem no teto. A Cheyenne tem vidros traseiros e laterais acima do escudo arredondado dos canos, além de duas calhas de munição. A Sperry ventral tem um aro rebitado ao redor do visor central e a Bendix tem um painel de acesso na carenagem. [Cúpula Sperry preservada](https://www.twinbeech.com/sperryturretforsale.htm) · [Fotografia de época da instalação Cheyenne](https://warbirdsresourcegroup.org/pix_for_wix/cheyenne_mods/WRG-000056369.jpg)

## Instrumentos, evasão e combate

O HUD usa mostradores de época para velocidade indicada aproximada em mph, giro direcional em graus a partir do norte do mapa, razão de subida ou descida em milhares de pés por minuto e horizonte artificial de arfagem e inclinação lateral. Os mostradores ficam no HUD do artilheiro para leitura durante o voo. [Manual de treinamento do B‑17, painel de instrumentos](https://curioandrelic.com/fieldmanuals/misc-us-aircraft/b-17-pilot-training-manual-for-the-flying-fortress-b17.pdf#page=40). Os caças disparam em rajadas com traçantes azuis da escolta e laranja dos interceptadores. Os rastros acompanham o projétil em 3D e ficam ocultos atrás da fuselagem e das outras superfícies. Os disparos dos dois lados têm som estéreo e ficam mais abafados e baixos com a distância.

A velocidade indicada é calculada a partir da velocidade verdadeira e da pressão pitot-estática em atmosfera padrão. O mostrador exibe também o valor arredondado em mph. O B‑17G ganha velocidade durante a descida e perde durante a subida ou uma curva, dentro dos limites do modelo de voo. O horizonte e o esquema 3D acompanham a atitude do avião. A arfagem da fuselagem inclui uma compensação que aumenta quando a pressão dinâmica cai ou quando a aeronave inclina. A trajetória e o variômetro acompanham a razão efetiva de subida ou descida. O variômetro pneumático leva cerca de 6 a 7 segundos para se aproximar de uma nova razão constante. [Manual de instrumentos de voo da FAA](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/phak/10_phak_ch8.pdf)

O manual do piloto descreve curvas suaves em voo normal e recomenda comandos graduais de profundor. O manual de treinamento da AAF também destaca a resposta lenta do B‑17 a mudanças de potência e de comando em formação. O jogo usa uma resposta gradual, com taxas máximas estimadas de 12°/s em rolagem e 4°/s em arfagem e uma compensação nominal de 1,5° no cruzeiro da missão. A subida em formação usa a curva medida no B‑17G AAF 43‑37746 em junho de 1945, com 57.650 lb na decolagem, potência normal e 138 mph calibradas. O ensaio registrou 550 pés/min a 15.000 pés e 270 pés/min a 25.000 pés. [Manual AN 01‑20EF‑1, características de voo](https://www.militaryhistory.info/wp-content/uploads/2019/11/Pilots-Manual-for-Boeing-B-17-Flying-Fortress.pdf#page=35) · [Manual de treinamento da AAF, formação](https://hawesescapes.com/b-17-training-manual/) · [Ensaio do B‑17G AAF 43‑37746](https://www.wwiiaircraftperformance.org/B-17/B-17.html)

Os motores do Fw 190 e do Bf 109 têm timbres sintetizados distintos. A altura do som dos motores e dos disparos muda com a velocidade dos caças e do B‑17 ao longo da linha entre eles. O som chega em estéreo e fica mais fraco e abafado com a distância.

O piloto do B‑17 mantém a rota quando o ataque ainda está longe. Ao detectar um passe lateral iminente, ordena um pequeno desvio em formação. Em ameaças frontais, pode ordenar uma mudança de rumo de até 20° com descida rasa. Os dois alas corrigem velocidade e posição nas curvas e a formação retoma o rumo após a passagem. O Manual 50‑1 recomenda uma pequena mudança de rumo coletiva contra ataques frontais. A descida leve adapta relatos anteriores de virada descendente contra ataques do quadrante dianteiro. Os limites de 18° de inclinação e 4,3 m/s de descida para o líder são escolhas de jogo. As passagens ocorrem fora da corrida de bombardeio. [Manual 50‑1, §82g](https://upload.wikimedia.org/wikipedia/commons/1/15/NDL4009265_Manual_50-1%2C_lead_crew%2C_revised%2C_3_February_1945._Report_No._1-a%286%29%2C_USSBS_Index_Section_6.pdf#page=19) · [Entrevista de Haywood Hansell, 1943](https://www.8af.org/brigadier-general-hansell-august-1943.cfm) · [História oficial da USAAF, vol. II, cap. 8](https://ibiblio.net/hyperwar/AAF/II/AAF-II-8.html)

Os grupos alemães alternam passagens de flanco, frontais, de cauda e em mergulho. Há também aproximações frontais baixas e por baixo da cauda. As primeiras fazem uma saída descendente. Nas segundas, a aproximação é baixa e a subida ocorre perto da passagem. No ataque em mergulho, o caça cruza por baixo da formação antes de se afastar. As rotas, distâncias e a sequência das ondas foram adaptadas para o jogo e para a formação de três bombardeiros. [Relatório da 3ª Divisão de Bombardeio, 11 de novembro de 1943](https://wartimearchive.com/document/german-fighter-tactics-against-flying-fortresses-1943) · [Transcrição das manobras](https://www.combatsim.com/printer.php?action=review&id=561&page=1)

Os atacantes escolhem entre os três bombardeiros conforme a geometria da aproximação, exposição, danos e os ataques já em curso. Avaliam um novo alvo ao reagrupar e depois da perda de um bombardeiro. A escolta leva em conta a urgência da ameaça e sua própria posição para dividir a cobertura. [Manual do Departamento de Guerra dos EUA sobre forças alemãs, seção de caça](https://www.ibiblio.org/hyperwar/Germany/HB/HB-10.html)

O filme mostra um aro metálico sobre a Browning que gira com ela entre 5:16 e 5:21. Os círculos claros de 11:34–11:38 ilustram as distâncias de deflexão. Nos postos de cintura, a câmera e os RADS seguem a linha entre o aro traseiro e a massa de mira dianteira. Na Cheyenne, seguem o eixo do vidro da mira reflexiva. Os canos ficam abaixo dessa linha e continuam sendo a origem dos disparos. A escala usa cerca de 35 milirradianos por raio, seguindo a referência contemporânea da Marinha dos EUA. [*Position Firing*, National Archives, 5:16](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=316s) · [Demonstração de deflexão, 11:34](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=694s) · [Manual de artilharia aérea da Marinha dos EUA](https://www.ibiblio.org/hyperwar/USN/ref/AirGunnery/SIGHTS2.html)

## Pontuação

Cada acerto não letal do artilheiro ou da escolta vale 25 pontos, e cada abate confirmado vale 100 pontos. Ambos são multiplicados pela onda em que o inimigo entrou. O disparo que confirma o abate recebe os pontos do abate. Perder um bombardeiro ala custa 200 pontos e perder um caça da escolta custa 100. O saldo pode ficar negativo. O HUD atualiza o total durante o voo e o relatório final mostra o crédito por acertos e abates e os descontos por perdas.

## Perfis de voo

A velocidade é TAS. Os controladores usam metros e segundos, interpolação linear por altitude e os mesmos limites durante formação, interceptação, passagem e reagrupamento. O raio de virada é `V² / (g × tan(|inclinação|))`. O piso de velocidade aumenta com a altitude e com o fator de carga de uma curva coordenada. O teto de serviço de referência é usado como limite operacional.

| Variante | Âncora de velocidade do jogo | Condições de referência |
|---|---|---|
| B‑17G | 128,3 m/s a 7.620 m | Teto divulgado de 10.851 m. Peso e potência correspondentes ao ponto de velocidade indisponíveis nas fontes abertas consultadas. [390th Memorial Museum](https://www.390th.org/stories/b-17-the-flying-fortress/) · [Manual AN01-20EF-1](https://app.aircorpslibrary.com/document/viewer/12d6d566-3e69-48b6-b680-a5ba00106fb7) |
| B‑24J | 129,6 m/s a 7.620 m | A ficha canadense lista 29.484 kg de peso bruto e 8.534 m de teto. Potência e peso de ensaio da velocidade indisponíveis. [RCAF, ficha B‑24J](https://publications.gc.ca/collections/collection_2024/mdn-dnd/D2-657-2024-eng.pdf#page=137) · [Dados B‑24J com altitude de velocidade](https://www.aviation-history.com/consolidated/b24.html) |
| P‑51D‑15NA | 197,6 m/s a 7.925 m | 4.427 kg na decolagem, sem carga externa e com os suportes de bomba. WEP a 3.000 RPM e 67 inHg. Subida de 18,288 m/s a 1.463 m e 16,256 m/s a 5.791 m. Teto de 12.680 m. [Wright Field, 44‑15342](https://www.wwiiaircraftperformance.org/mustang/p51d-15342.html) |
| Spitfire F Mk IX | 180,2 m/s a 8.352 m | BF.274, Merlin 61, 3.393 kg, sem tanque externo. 3.000 RPM e +15,2 psi nessa altitude. Subida de 19,61 m/s a 3.840 m e 15,34 m/s a 7.681 m. Teto de 13.228 m em potência de combate. [A&AEE, ensaio BF.274](https://wwiiaircraftperformance.com/org/spitcom/mk9/spitFmkIX_BF274.html) |
| Fw 190 A‑8 | 178,9 m/s a 6.300 m | Normaljäger de 13/11/1943. O resumo indica 13,4 m/s de subida ao nível do mar e 13,6 m/s a 900 m. Peso e potência do ponto não constam do resumo. Teto de 11.100 m estimado. [Curvas Focke-Wulf](https://www.wwiiaircraftperformance.com/org/fw190/a8/fw190a8.html) |
| Bf 109 G‑6 | 169,4 m/s a 6.420 m | W.Nr. 16476, DB 605 A, configuração tropical. 2.600 RPM e 1,3 ata para subida. 3.260 kg na decolagem do ensaio de teto de 11.130 m. O relatório indica 3.360 kg em configuração operacional completa. [Messerschmitt, relatório 109 10 L 43](https://wwiiaircraftperformance.com/org/me109/g/me109g-16476.html) · [Ensaios táticos RAF](https://www.wwiiaircraftperformance.com/org/me109/g/me109g6-tactical.html) |

A aceleração, a desaceleração, a descida, o estol, a rolagem, os limites de inclinação e os pontos intermediários sem medição publicada são estimativas de jogo em [src/aircraft.js](src/aircraft.js). A curva de subida do B‑17G, B‑24J e Bf 109 é estimada. As tríades e a divisão dinâmica da escolta entre dois bombardeiros são adaptações para a missão. [National WWII Museum](https://www.nationalww2museum.org/war/articles/eighth-air-force-vs-luftwaffe) · [National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/1519676/fighter-escort-little-friends/)

Os artilheiros da IA buscam contatos no setor de cada posto e acompanham os que conseguem ver até 1 km. Eles dão prioridade a um inimigo ao alcance com linha de tiro livre e continuam observando durante uma pane ou um superaquecimento. O acompanhamento tem percepção atrasada, erro de seguimento e rajadas variáveis. [*Position Firing*, U.S. National Archives](https://www.youtube.com/watch?v=mXbCbpPQPVc) · [*Sperry Upper Turrets: Operation and Servicing*, Australian War Memorial](https://www.awm.gov.au/collection/F02315)

Cada janela identifica um avião visível com seu modelo, a distância arredondada em passos de 50 m e um indicador de altitude relativa (↑, ↓ ou ↔). Inimigos aparecem em âmbar e aliados em azul. A indicação no HUD adapta para o jogo o tema de reconhecimento visual dos filmes de instrução. [*Focke-Wulf 190*, Imperial War Museums](https://film.iwmcollections.org.uk/r/856)

A planta, o perfil e o modelo de atitude registram os impactos de projéteis inimigos no nosso B‑17. As marcas piscam no momento do acerto e ficam vermelhas pelo restante da missão. As duas camadas de nuvens são geradas localmente e compartilham as mesmas coordenadas entre todas as janelas.

Para as falas, foram consultados o [303rd Bomb Group](https://www.303rdbg.com/hanl/1991-03.pdf#page=7) e a [história oral de Charles Getty](https://oralhistory.sas.rutgers.edu/images/PDFs/getty_charles.pdf#page=42).

## Regerar e verificar

`python3 build.py` gera o arquivo autocontido sem pacotes Python externos. Com Playwright e Chromium instalados, execute `python3 tests/offline_browser.py`. A suíte abre o HTML por `file://` com a rede bloqueada e verifica WebGL, geometria dos recortes, cinta, colisões, perfis de voo, escolta, demo e controles. A opção `?seed=777` reproduz as decisões aleatórias da missão. Os chamados de rádio usam a voz `am_michael` do Kokoro‑82M. O jogo embute os áudios PCM mono de 16 bits a 12 kHz. [Kokoro‑82M, Apache 2.0](https://huggingface.co/hexgrad/Kokoro-82M)

<details>
<summary>Prompt original do protótipo</summary>

# Prompt Consolidado: "POSITION FIRING // B-17 WAIST GUNNER 1944"

Crie um simulador de combate aéreo 3D em arquivo único (`index.html`) utilizando **WebGL nativo + HTML5 Canvas 2D (HUD)** e **Web Audio API**, inspirado no clássico filme oficial de treinamento de artilharia aérea da USAAF (United States Army Air Forces) da Segunda Guerra Mundial: **"Position Firing" (1943/1944 — Training Film 1-3347)**, disponível no YouTube (*"Position Firing - WWII USAAF B-17 Aerial Gunnery Training Film"*) https://www.youtube.com/watch?v=aoHOVUKOc0M, que ensina aos artilheiros das Fortalezas Voadoras B-17 os princípios de tiro de deflexão (*lead/deflection shooting*), cálculo de ângulos de ataque e uso da retícula concêntrica contra interceptadores da Luftwaffe.

---

## 1. Estética Visual, Shaders & Renderização WebGL 3D
* **Identidade Visual CRT Tática + Camuflagem WWII**:
  * Interface em estilo monitor vetorial CRT 1944 com fósforo verde (`#3dff7f`), alertas em âmbar/laranja (`#ff7b1c`), *scanlines* sutis e vinheta.
  * **Shader Per-Fragment Phong + Rim Lighting + Camuflagem Procedural WWII**:
    * Iluminação direcional dupla + luz hemisférica céu/solo, reflexos especulares metálicos e efeito Fresnel nas bordas.
    * Texturização procedural no *Fragment Shader* com padrões autênticos (Luftwaffe RLM 74/75 + faixas amarelas no nariz/pontas das asas, alumínio natural P-51D com nariz vermelho, RAF Dark Green/Ocean Grey e acabamento metálico/oliva USAAF), além de linhas de junção de painéis e opção de alternar para modo monocromático CRT.
  * **Arestas Filtradas por Ângulo de Vinco (*Crease-Angle Edge Filtering*)**:
    * Desenha apenas as linhas de silhueta e vincos estruturais relevantes (ângulos $> 32^\circ$), evitando poluição visual de malhas trianguladas diagonais.

---

## 2. Modelos 3D CAD (3-Vistas) & Suporte a Arquivos `.GLB` / `.ZIP`
* **Construção Procedural a partir de Plantas de 3 Vistas (Superior, Frontal e Lateral)**:
  * **Interceptadores Inimigos (Luftwaffe)**: *Focke-Wulf Fw 190 A-8 Würger* e *Messerschmitt Bf 109 G-6*.
  * **Escolta Aliada**: *North American P-51D Mustang* e *Supermarine Spitfire Mk.IX* (com asas elípticas).
  * **Bombardeiros Pesados**: *Boeing B-17G Flying Fortress* (com torre de queixo Bendix, torre dorsal Sperry e *Ball Turret* ventral) e *Consolidated B-24J Liberator* (asa alta Davis e empenagem dupla oval).
  * Todos os aviões possuem perfis aerodinâmicos NACA e **hélices animadas com discos translúcidos de desfoque de movimento (*motion-blur prop discs*)**.
* **Importador Nativo de Modelos `.GLB` e `.ZIP`**:
  * No **Hangar de Reconhecimento 3D** (tela inicial interativa com fichas técnicas e rotação orbital).

---

## 3. Interior & Exterior Fiéis do Boeing B-17G (Baseado no Cutaway Técnico)
* **Janelas Laterais Escalonadas (*Staggered Waist Hatches*)**:
  * Fuselagem cilíndrica interna opaca de alta resolução com curvas suaves e recortes exatos para as duas janelas escalonadas: **Boreste (`090°`)** posicionada mais à frente (`z = +0.05` a `+1.25`) e **Bombordo (`270°`)** posicionada mais atrás (`z = -1.15` a `+0.05`), conforme a planta em corte do B-17.
  * Detalhes internos completos visíveis durante a travessia: cavernas estruturais circulares, passarela central de piso, anteparas dianteira e traseira, cilindros amarelos de oxigênio *Type G-1*, caixas de munição `.50 Cal` e molduras curvas embutidas com suportes K-5.
* **Exterior do Próprio B-17G Visível pelas Janelas**:
  * Asa enflechada, 4 naceles dos motores Wright R-1820 Cyclone com hélices girando e empenagem vertical/horizontal visíveis do lado de fora, com detecção real de colisão caso o artilheiro dispare contra a própria asa.
* **Metralhadora Browning M2 `.50 Cal`**:
  * Apenas a ponta do cano perfurado e a massa de mira aparecem projetadas para fora da abertura da janela, com recuo físico a cada disparo.

---

## 4. Mecânicas de Combate, Travessia de 180° & Controles
* **Migração Automática de 180° Entre as Metralhadoras**:
  * Ao girar a mira além da borda da janela ($\ge 58^\circ$) ou pressionar `[Q]`, a câmera executa uma travessia cinematográfica suave de `1,85 s` pelo interior da cabine entre a Browning M2 de **Boreste (`090°`)** e a de **Bombordo (`270°`)**.
* **Trava de Segurança na Moldura & Retícula de Deflexão**:
  * Impede disparos contra a parede interna da fuselagem quando a mira sai do arco livre da janela (emitindo alerta visual e sonoro).
  * Retícula concêntrica de deflexão inspirada no filme *Position Firing* para cálculo de *lead* em alvos em movimento.
* **Ataques Bilaterais, Escolta Aliada & Modos de Jogo**:
  * Ondas progressivas de caças Fw 190 e Bf 109 atacam simultaneamente pelos flancos de **Boreste** e **Bombordo**, enquanto um B-17G/B-24J ala e caças P-51D/Spitfire voam em formação.
  * Controles completos para **Mouse (com trava automática via *Pointer Lock* e fallback suave)**, **Teclado** (`WASD`/Setas, `Espaço`, `Q`, `H`), **Touch mobile**, **Modo Demo IA** e **Tela de Fim de Missão**.

---

## 5. Engenharia de Áudio Procedural (Web Audio API)
* **Ruído de Rádio Apenas com Estática**:
  * Canal contínuo de estática atmosférica filtrada (sem zumbidos graves de alternador) combinado com estalos de *squelch* de microfone de carbono antes e depois de cada chamada tática do intercomunicador da tripulação.
* **Armamento e Impactos Dramáticos**:
  * Disparos da Browning M2 `.50 Cal` sintetizados com impacto sub-grave e estalo supersônico, som metálico de bloqueio na moldura da janela e explosões em camadas para alvos abatidos.
  * varied 1944 crew terminology ("Bandits!", "Enemy fighters!", "190s!", "Messerschmitts!", "Bogeys!") with urgent/panicked shouting cadence (rate, pitch, exclamation emphasis) and a Web Audio API WWII carbon-mic bandpass + overdrive radio distortion effect (synthesizing radio static burst, squelch click, and voice modulation even when browser TTS voices are silent or muted).
  Sempre que novos caças inimigos ou escoltas são avistados, o sistema identifica automaticamente a quantidade (ex.: "Two 190s", "Bandit"), o modelo ("FW-190", "Me 109", "P-51 Mustangs"), a direção no relógio relativo ao nariz do B-17 (12, 3, 6, 9 o'clock) e a altitude relativa (high, level, low), exibindo o chamado em inglês e português no painel superior e reproduzindo por voz via Web Speech API (com botão VOZ: ON/OFF no canto superior direito).
</details>
