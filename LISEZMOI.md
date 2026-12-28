# Veille VTC

Un outil de veille sur les VTC, dans votre navigateur, avec une IA gratuite en ligne.

## Démarrer

1. Décompressez le dossier.
2. Lancez l'outil :
   - **Windows** : double-cliquez sur `Lancer-Windows.bat`.
   - **Mac** : double-cliquez sur `Lancer-Mac.command`. Si le Mac bloque l'ouverture, allez dans Réglages Système, Confidentialité et sécurité, puis « Ouvrir quand même ».
   - **Linux** : `./lancer-linux.sh`
3. Le navigateur s'ouvre sur http://localhost:4242.
4. Dans **Réglages**, choisissez Groq, Google Gemini ou Mistral, cliquez sur le lien pour créer une clé gratuite, puis collez-la. Le fil d'actualités marche aussi sans clé.

Claude est proposé en option. Il demande une clé API, payante à l'usage ; un abonnement Claude ne peut pas être relié directement. Avec Claude, les tâches automatiques sont coupées au départ, pour ne rien dépenser sans vous.

Il faut Python 3.9 ou plus récent. Il est présent sur la plupart des Linux ; sur Windows et Mac, le lanceur ouvre la page de téléchargement s'il manque. Rien d'autre à installer.

## Ce que fait l'outil

- **À venir** : la page d'accueil. Les changements annoncés pour les VTC en France, avec leur date d'effet quand elle est connue, puis les textes, négociations et recours en préparation. Chaque ligne dit si c'est décidé, en discussion ou seulement demandé. Les nouveautés sont signalées, et vous pouvez activer une notification dans les réglages.
- **Fil** : une seule liste, avec uniquement les évolutions importantes du métier en France : règles, cotisations, commissions, accès à la profession, marché. Tout en haut, « Important » réunit jusqu'à trois sujets de fond dont plusieurs médias parlent en ce moment. Le reste se retrouve par le lien « Voir les articles écartés », en bas de page. Avec une clé, l'IA affine ce tri et relève les changements à venir dans le texte des articles.
- **Synthèse** : ce qui arrive, ce qui vient de changer et ce qu'il faut surveiller, rédigé par l'IA avec un lien vers chaque source. À copier ou à télécharger.
- **Demander** : posez une question, l'IA répond à partir des articles collectés.
- **Réglages** : clé d'IA, sources, fréquence de collecte.

## À savoir

- L'outil collecte tant que sa fenêtre est ouverte. Ctrl+C l'arrête. Après une mise à jour, relancez-le : l'ancienne version est remplacée toute seule, ou un message vous demande de fermer sa fenêtre.
- Google Actualités ne donne que les titres. L'IA ne résume un article que si son texte est accessible ; sinon elle s'en tient au titre.
- « À venir » ne connaît que ce que les articles collectés annoncent. Vérifiez une date importante dans la source, ou sur Légifrance.
- L'IA peut se tromper. Ouvrez la source avant de diffuser une information.
- Les flux de Bing Actualités sont réservés à un usage personnel et non commercial. Pour un autre usage, coupez-les dans les réglages.
- Les articles et vos questions sont envoyés au service d'IA choisi. Google et Mistral peuvent s'en servir pour améliorer leurs modèles dans leur offre gratuite : n'y mettez rien de confidentiel.
- Chaque offre gratuite a une limite quotidienne, qui peut changer. N'activez pas la facturation chez le service si vous voulez être sûr de ne rien payer.
- Vos articles et votre clé sont dans le dossier `donnees`, sur votre ordinateur. Ne partagez pas ce dossier.
