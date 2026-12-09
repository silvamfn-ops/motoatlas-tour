# MotoAtlas Tour (v1.1.0)

Copiloto Pedestre, Mapa de Grupo em Tempo Real e Concierge IA Local para o ecossistema **MotoAtlas**.

## Novidades da v1.1.0

- **Localização dos Participantes em Tempo Real no Mapa (`Supabase Realtime Presence`):**
  - Canal dedicado `motoatlas-tour-grupo-<trip_id>` sem tabelas extra na base de dados.
  - Mostra cada viajante no mapa da cidade com iniciais, distância a pé em metros e tempo estimado a pé, além dos botões **🎯 Grupo** e **📡 Visível / 🙈 Oculto**.
- **Concierge IA Local (`aiTourConcierge.js`):**
  - Pesquisa restaurantes, cafés/esplanadas e pontos de interesse num raio de 900 m a partir do GPS atual via **OpenStreetMap Overpass**.
  - Gera recomendações personalizadas para a hora do dia (com suporte opcional para chave **Google Gemini `gemini-2.5-flash`**) e permite marcar qualquer restaurante ou monumento diretamente no mapa com um toque.
- **Ícones Nativos iOS (`apple-touch-icon.png` 180×180 px):**
  - Corrige a pré-visualização ao usar *Adicionar ao Ecrã Principal* no Safari do iPhone.
