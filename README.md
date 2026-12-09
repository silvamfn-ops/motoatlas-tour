# MotoAtlas Tour (v1.2.1)

Aplicação PWA (*Progressive Web App*) mobile-first desenhada para iPhone e Android como **copiloto pedestre e guia cultural offline** do ecossistema **MotoAtlas**.

## Funcionalidades Principais

- **Radar da Mota Estacionada (`Hoje`):** Puxa o ponto de estacionamento planeado da etapa ou permite gravar com um toque as coordenadas GPS exatas, nota do lugar e fotografia onde deixaste a mota, com distância em tempo real, bússola e navegação a pé direta para o Apple Maps / Google Maps.
- **Roteiro Pedestre Interativo (`Roteiro`):** Sincroniza os cronogramas a pé (`sub_itinerary`) criados no MotoAtlas Studio, permite marcar visitas como concluídas, abre o mapa pedestre interativo e liga diretamente às fichas culturais.
- **Guia Cultural & Áudio-Guia PT-PT (`Guia IA`):** Apresenta todas as fichas técnicas culturais com fotografias em destaque (`hero_photo_url`), dados históricos, dicas de visita e leitura em voz alta nativa (`SpeechSynthesis` PT-PT).
- **Cofre de Bilhetes & Alojamentos (`Cofre`):** Acesso rápido offline a bilhetes, anexos e códigos QR em modo de alto contraste, além das reservas de hotéis com navegação direta.
- **Comitiva & Cartão SOS (`Comitiva`):** Chamada rápida e WhatsApp para os companheiros de viagem, botão de emergência `112` e cartão médico/seguro ocultável.
- **Modo Offline Real:** Sincroniza toda a viagem para armazenamento local do telemóvel assim que abres a app com rede, funcionando dentro de monumentos e centros históricos sem internet.

## Instalação no GitHub Pages & iPhone

1. Cria um repositório `motoatlas-tour` no GitHub e faz upload destes ficheiros.
2. Em **Settings → Pages → Build and deployment**, seleciona **GitHub Actions**.
3. No **MotoAtlas Studio** (*Comitiva & Convites*), configura o link da app Tour e partilha o **Link Mágico** com os viajantes para configuração automática no telemóvel.
4. No Safari do iPhone, toca em **Partilhar → Adicionar ao Ecrã Principal** para instalar como aplicação nativa.

## Novidades da v1.2.1 (Fusão completa com a v1.0.0)

- **Preserva 100% da arquitetura original ligada ao MotoAtlas Studio:** Radar da Mota Estacionada (`Hoje`), Cronogramas Pedestres `sub_itinerary` com check-in (`Roteiro`), Fichas Técnicas Culturais com fotos e Áudio-Guia PT-PT (`Guia IA`), Cofre de Bilhetes/Alojamentos (`Cofre`) e Comitiva/Cartão SOS (`Comitiva`).
- **Localização dos Participantes em Tempo Real no Mapa (`Supabase Realtime Presence`):** Todos os membros da comitiva aparecem no `WalkingMapModal` com iniciais e distância a pé em tempo real, com botões **🎯 Grupo** e **📡 Visível / 🙈 Oculto**.
- **Concierge IA Local (`LocalAiConciergeModal.jsx`):** Pesquisa restaurantes, cafés/esplanadas e pontos de interesse num raio de 900 m a partir do GPS atual via OpenStreetMap Overpass, com recomendações adaptadas à hora do dia (suporte opcional para Google Gemini) e marcação direta no mapa pedestre.
- **Ícones Nativos iOS (`apple-touch-icon.png` 180×180 px):** Corrige a pré-visualização ao adicionar ao ecrã principal no Safari do iPhone.

## Novidades da v1.2.1

- **Cartão de Destaque para o Roadbook Integral (PDF):** Deteta automaticamente o documento `doc_type = 'roadbook_pdf'` carregado no **MotoAtlas Studio** e apresenta-o no topo da aba **Cofre** (com botão direto **`📥 Abrir / Guardar PDF`** e dica de gravação local no telemóvel) e como atalho rápido na aba **Hoje**.
