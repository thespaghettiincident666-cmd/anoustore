# Modèles e-mail Anou Store

Ces modèles HTML sont conçus pour Supabase Auth, avec une présentation noire et dorée et les variables officielles Supabase.

## Installation

1. Ouvrir **Supabase Dashboard → Authentication → Email Templates**.
2. Pour **Reset Password**, copier le contenu de `reset-password.html`.
3. Pour **Confirm signup**, copier le contenu de `confirm-signup.html`.
4. Pour la notification **Password changed**, activer la notification puis copier `password-changed.html`.
5. Enregistrer et envoyer un e-mail de test.

Les liens utilisent `{{ .ConfirmationURL }}` afin de conserver le mécanisme sécurisé de Supabase. Les liens de retour pointent actuellement vers https://anoustore.onrender.com.

**Expéditeur :** ces modèles changent l'apparence et les sujets des e-mails, pas l'adresse d'expédition. Sans domaine personnel et SMTP, l'expéditeur reste celui configuré dans Supabase.

Aucun crédit, logo tiers ou filigrane n'est inclus.
