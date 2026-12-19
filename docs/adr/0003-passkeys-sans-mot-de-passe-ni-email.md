# 0003 — Des passkeys, sans mot de passe ni e-mail

On se connecte seulement avec une passkey. Si tous ses appareils sont perdus, on demande un lien de récupération à un Admin, qui le transmet lui-même. L'application n'envoie donc aucun e-mail et n'en demande aucun.

Conséquences : les passkeys sont liées au nom de domaine. Il doit être choisi avant la première inscription ; le changer oblige à récupérer tous les Comptes. Un Admin peut techniquement entrer dans le Compte d'un autre : c'est accepté dans un cercle de confiance, et visible, car la récupération déconnecte les autres appareils.

Options écartées : mot de passe (à retenir), lien magique par e-mail (serveur SMTP et délivrabilité), codes de secours (perdus par ceux qui en auraient besoin).
