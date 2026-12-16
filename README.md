# MotoAtlas Solo (v2.6.8)

Cockpit GPS autónomo e 100% offline para motociclistas, construído com **React + TypeScript + Tailwind + MapLibre GL JS (PMTiles)**.

## Destaques da Arquitetura v2.6.8
- **Motor Vetorial GPU a 60 fps (`MapLibre GL JS`):** Rotação fluida de 360° sincronizada com a bússola inercial e inclinação 3D em modo *Heading-Up*.
- **Mapas Vetoriais Offline por Região (`.pmtiles`):** Suporte multi-região (Portugal Continental, Andaluzia, Extremadura, Galiza, Pirenéus & Sul de França) com troca automática por fronteira GPS e downloader integrado.
- **Ecrã Preto OLED & Modo Sol / LCD:** Leitura de alto contraste com setas reforçadas, antevisão de faixas (*Lane Guidance*) e distâncias naturais (`m` até 999 m, `km + m` a partir de 1000 m).
- **Diário de Bordo GPX + Aprendizagem Local de Hábitos:** Exportação `.GPX` com velocidade ponto-a-ponto e aprendizagem local de corredores e ritmos habituais (100% no dispositivo, sem nuvem).

## Instalação Limpa (GitHub Pages)
1. Criar um novo repositório público no GitHub (ex.: `motoatlas-solo-v2`).
2. Carregar todos os ficheiros deste pacote para a branch `main`.
3. Em **Settings → Pages → Source**, selecionar **GitHub Actions**.
4. Aguardar o visto verde em **Actions** e adicionar o URL ao ecrã principal do iPhone (**Partilhar → Ecrã principal**).

- **v2.8.2:** Atualização do rótulo da versão nas Configurações e incremento da cache do Service Worker (`v282-clima-trafego`) para forçar atualização imediata nos navegadores.
