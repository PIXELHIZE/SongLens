# SongLens

[한국어](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Français](README.fr.md)

Identifiez le morceau qui passe sur votre PC Windows ou votre Mac avec un raccourci clavier. Le panneau s’ouvre par-dessus votre navigateur ou votre jeu. Vous pouvez y lire le titre et le nom de l’artiste, les copier ou ouvrir la page du morceau. L’interface de l’application est en coréen.

## Premiers pas

**Windows 10 ou 11, x64.** Téléchargez l’exécutable Windows depuis la [dernière version](https://github.com/PIXELHIZE/SongLens/releases/latest). Placez-le dans le dossier où vous comptez le garder et ouvrez-le une fois. Lancez la musique et appuyez sur `Ctrl+Maj+Espace`. À la prochaine ouverture de session, SongLens démarrera dans la zone de notification. Pour désactiver ce démarrage, ouvrez **설정 → Windows 로그인 시 자동 시작**. Si vous déplacez l’exécutable, ouvrez-le une fois depuis son nouvel emplacement.

**macOS 15 ou ultérieur.** Dans la [dernière version](https://github.com/PIXELHIZE/SongLens/releases/latest), choisissez l’archive dont le nom se termine par `macOS-arm64.zip` pour une puce Apple ou `macOS-x64.zip` pour un processeur Intel. Le menu **Pomme → À propos de ce Mac** indique le type de puce. Décompressez l’archive, placez **SongLens.app** dans **Applications** et ouvrez-la. La version Mac n’a pas été notariée par Apple. Si macOS bloque la première ouverture, vérifiez l’application dans **Réglages Système → Confidentialité et sécurité** puis autorisez son ouverture.

Lancez la musique et appuyez sur `Contrôle+Maj+Espace`. À la première recherche, autorisez SongLens à enregistrer **le son du système**. Si aucun son n’est détecté après cette autorisation, quittez l’application depuis la barre des menus, puis rouvrez-la.

## Raccourcis clavier

| Windows | macOS | Action |
| --- | --- | --- |
| `Alt+Espace` | `Option+Espace` | Afficher ou masquer le panneau |
| `Ctrl+Maj+Espace` | `Contrôle+Maj+Espace` | Ouvrir le panneau et identifier le morceau |
| `Entrée` | `Retour` | Lancer ou annuler la recherche depuis le panneau ou la fenêtre principale |
| `Échap` | `Échap` | Fermer le panneau ou quitter les réglages |

Faites glisser le haut du panneau pour le déplacer. Les deux raccourcis globaux se modifient dans les réglages de la fenêtre principale.

## Comment les morceaux sont identifiés

SongLens calcule une empreinte audio et la recherche auprès de Shazam. Si le premier extrait ne suffit pas, l’application écoute un passage plus long. Pour les concerts et les reprises, le modèle multilingue Whisper peut transcrire les paroles sur votre ordinateur. SongLens recherche ensuite des morceaux sur Apple Music et compare leurs paroles avec celles de LRCLIB. Si aucun morceau ne correspond, l’application écoute un nouvel extrait.

Pour les paroles japonaises, la recherche commence dans le catalogue japonais et tient compte de la prononciation des kanji et des kana. Si les paroles ne permettent pas de départager plusieurs interprètes, seul le titre s’affiche.

## Modèle de transcription et confidentialité

La première recherche par paroles télécharge un modèle Whisper d’environ 574 Mo et le conserve sur votre ordinateur. Dans les réglages, **가사로 다시 찾기** permet de désactiver cette recherche et **가사 인식 언어** de choisir la langue de transcription.

SongLens capte le son uniquement pendant une recherche. L’application envoie une empreinte audio à Shazam, de courts extraits de paroles à Apple et les titres et artistes candidats à LRCLIB. Les fichiers temporaires de transcription sont supprimés en fin de traitement.

## Exécuter le projet depuis les sources

Il faut Node.js 22.12 ou ultérieur et une connexion Internet. Sous Windows, la transcription nécessite le [runtime Microsoft Visual C++ x64](https://learn.microsoft.com/fr-fr/cpp/windows/latest-supported-vc-redist). Sous macOS, installez les outils en ligne de commande de Xcode et CMake pour compiler le moteur de transcription au premier lancement.

```sh
npm ci
npm start
```

Dans PowerShell, vous pouvez utiliser `npm.cmd`. Lancez les tests avec `npm test`. Pour créer une distribution, exécutez `npm run package:win` ou `npm run package:mac` sur le système cible. Le résultat se trouve dans `dist/`.

## Licence

Le code source de SongLens est distribué sous licence MIT. Les bibliothèques et les polices conservent leurs licences respectives. [Licence MIT](LICENSE) · [GSAP](https://gsap.com/standard-license/) · [Pretendard](assets/fonts/Pretendard-LICENSE.txt)
