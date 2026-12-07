# FrostPom en producción (v5.0.0)

Guía para pasar de la prueba cerrada a producción en Google Play: las respuestas del formulario "Solicitar acceso a producción", las novedades de la versión y los pasos para publicar.

> Las respuestas salen de lo que pasó en la prueba cerrada (noviembre de 2026). **Léelas antes de pegarlas:** si algo no es exactamente así, cámbialo. Google revisa que lo que dices coincida con lo que vio en la prueba.

---

## 1. Formulario "Solicitar acceso a producción"

Cada respuesta cabe en el límite de 300 caracteres del formulario.

### Paso 1 de 3. Información sobre tu prueba cerrada

**¿Cómo reclutaste usuarios para tu prueba cerrada?**

```text
Invité a amigos, familiares y compañeros de la universidad. Les expliqué la app en persona y por WhatsApp, les envié el enlace de inscripción de Google Play y les pedí que la usaran para estudiar y me contaran todo lo que fallara o les costara entender.
```

**¿Cómo de fácil te ha resultado reclutar testers?** Difícil.

**Describe las interacciones que has recibido de los testers durante la prueba cerrada**

```text
Usaron las funciones principales: el temporizador pomodoro, las cuentas en celular y computador, el ranking global, la mascota, la tienda de gemas y las notificaciones. El uso fue el de un usuario real: sesiones de estudio de verdad y la misma cuenta en dos aparatos, como esperamos.
```

**Resume los comentarios que has recibido de los testers e indica cómo los has recogido**

```text
Los recogí por WhatsApp, con capturas de pantalla, y en persona. Reportaron: progreso que no aparecía entre celular y computador, errores al iniciar sesión, nombres ofensivos en el ranking, lentitud, una notificación que se abría sola y precios mal configurados.
```

### Paso 2 de 3. Sobre tu aplicación

Google cambia a veces el texto de las preguntas; usa la respuesta que corresponda.

**¿Quién es el público objetivo de tu aplicación?**

```text
Estudiantes de colegio y universidad, y cualquier persona que quiera concentrarse mejor al estudiar o trabajar. La app está en español e inglés. Los menores de 13 usan una cuenta solo en su teléfono, sin datos en línea ni anuncios.
```

**Describe cómo tu aplicación ofrece valor a los usuarios**

```text
FrostPom convierte el estudio en un juego: un temporizador pomodoro con rangos, misiones, logros y una mascota que se cuida estudiando, más un ranking global con un límite saludable de 4 horas al día. El progreso se guarda en línea y se comparte entre celular y computador.
```

**¿Cuántas instalaciones esperas en el primer año?** Elige la opción más baja. Sin presupuesto de anuncios es lo realista, y no cambia nada de tu cuenta.

### Paso 3 de 3. Preparación para la fase de producción

**¿Qué cambios has hecho en tu aplicación a partir de lo que aprendiste en la prueba cerrada?**

```text
Arreglé la sincronización de cuentas entre aparatos y el reloj en vivo, reforcé el filtro de nombres del ranking, hice la app más rápida, cambié la notificación, aclaré los errores de contraseña, corregí los precios y agregué entrar con Google, Microsoft y Discord.
```

**¿Cómo has decidido que tu aplicación está lista para la fase de producción?**

```text
Corregí todos los errores que reportaron los testers y los volví a probar en mi celular Android. Además, 135 pruebas automáticas y las pruebas de punta a punta pasan, hice una revisión de seguridad del código y del servidor, y probé compras, anuncios y cuentas.
```

Google suele responder en **7 días o menos**. Mientras tanto, deja a tus testers inscritos.

---

## 2. Novedades de la versión 5.3.1

> La 5.3.0 trae todo lo de la 5.2.0 y la 5.2.1 (idiomas, banderas para los 219 países, paisaje) más el código para confirmar el correo al crear la cuenta. Tus usuarios vienen de la 5.0.0, así que estas notas cuentan todo eso.

Van en **Producción → Crear versión → Notas de la versión** (máximo 500 caracteres por idioma; ya están medidos). Primero agrega los 13 idiomas nuevos a la ficha (`docs/PASO-A-PASO-FINAL.md`, paso 7): Play Console solo acepta notas en los idiomas que tu ficha ya tiene. Si alguno todavía no está, borra su bloque antes de guardar.

```text
<es-419>
• FrostPom ahora habla 15 idiomas.
• Al crear tu cuenta con correo, te enviamos un código para confirmarlo.
• Banderas de verdad para cada país en tu perfil y en el ranking.
• Nueva fábrica, nuevo iglú y basura más detallada en el paisaje del polo.
• App más rápida y liviana en celulares sencillos.
</es-419>
<en-US>
• FrostPom now speaks 15 languages.
• When you sign up with email, we send you a code to confirm it.
• Real flags for every country in your profile and on the leaderboard.
• A new factory, a new igloo and more detailed trash in the polar scene.
• A faster, lighter app on simple phones.
</en-US>
<de-DE>
• FrostPom spricht jetzt 15 Sprachen, darunter Deutsch.
• Bei der Registrierung mit E-Mail schicken wir dir einen Code zur Bestätigung.
• Echte Flaggen für jedes Land in deinem Profil und in der Rangliste.
• Neue Fabrik, neues Iglu und detaillierter Müll in der Polarlandschaft.
• Schnellere und leichtere App auf einfachen Handys.
</de-DE>
<fr-FR>
• FrostPom parle maintenant 15 langues, dont le français.
• En créant ton compte avec un e-mail, tu reçois un code pour le confirmer.
• De vrais drapeaux pour chaque pays dans ton profil et le classement.
• Nouvelle usine, nouvel igloo et déchets détaillés dans le paysage polaire.
• Une app plus rapide et plus légère sur les téléphones modestes.
</fr-FR>
<ja-JP>
• FrostPom が日本語を含む15か国語に対応しました。
• メールでアカウントを作成すると、確認用のコードが届きます。
• プロフィールとランキングに、各国の国旗が表示されるようになりました。
• 極地の風景に、新しい工場とイグルー、細かく描かれたゴミが登場。
• 性能の低いスマホでも、より速く軽く動くようになりました。
</ja-JP>
<ko-KR>
• FrostPom이 이제 한국어를 포함한 15개 언어를 지원해요.
• 이메일로 계정을 만들면 확인 코드를 보내 드려요.
• 프로필과 랭킹에 나라별 국기가 표시돼요.
• 극지 풍경에 새 공장, 새 이글루, 더 자세한 쓰레기가 생겼어요.
• 사양이 낮은 휴대폰에서도 더 빠르고 가볍게 작동해요.
</ko-KR>
<pt-BR>
• O FrostPom agora fala 15 idiomas, incluindo português.
• Ao criar sua conta com e-mail, enviamos um código para confirmá-lo.
• Bandeiras de verdade para cada país no seu perfil e no ranking.
• Nova fábrica, novo iglu e lixo mais detalhado na paisagem polar.
• App mais rápido e leve em celulares simples.
</pt-BR>
<ru-RU>
• FrostPom теперь говорит на 15 языках, включая русский.
• При регистрации по почте мы отправим код, чтобы её подтвердить.
• Настоящие флаги стран в профиле и в рейтинге.
• Новая фабрика, новое иглу и подробный мусор на полярном пейзаже.
• Приложение быстрее и легче работает на простых телефонах.
</ru-RU>
<it-IT>
• FrostPom ora parla 15 lingue, tra cui l’italiano.
• Quando crei l’account con l’email, ti mandiamo un codice per confermarla.
• Bandiere vere per ogni paese nel tuo profilo e in classifica.
• Nuova fabbrica, nuovo igloo e rifiuti più dettagliati nel paesaggio polare.
• App più veloce e leggera sui telefoni semplici.
</it-IT>
<id>
• FrostPom kini tersedia dalam 15 bahasa, termasuk Bahasa Indonesia.
• Saat membuat akun dengan email, kami mengirim kode untuk mengonfirmasinya.
• Bendera asli setiap negara di profil dan papan peringkat.
• Pabrik baru, iglo baru, dan sampah yang lebih detail di pemandangan kutub.
• Aplikasi lebih cepat dan ringan di ponsel sederhana.
</id>
<ar>
• أصبح FrostPom يتحدث 15 لغة، منها العربية.
• عند إنشاء حسابك بالبريد، نرسل لك رمزًا لتأكيده.
• أعلام حقيقية لكل بلد في ملفك الشخصي وفي قائمة المتصدّرين.
• مصنع جديد وكوخ جليدي جديد ونفايات أكثر تفصيلًا في المشهد القطبي.
• تطبيق أسرع وأخف على الهواتف البسيطة.
</ar>
<tr-TR>
• FrostPom artık Türkçe dahil 15 dil konuşuyor.
• E-postayla hesap oluşturduğunda, onaylaman için bir kod gönderiyoruz.
• Profilinde ve sıralamada her ülke için gerçek bayraklar.
• Kutup manzarasında yeni fabrika, yeni iglo ve daha ayrıntılı çöpler.
• Basit telefonlarda daha hızlı ve hafif uygulama.
</tr-TR>
<vi>
• FrostPom giờ có 15 ngôn ngữ, gồm cả tiếng Việt.
• Khi tạo tài khoản bằng email, chúng tôi gửi mã để xác nhận email.
• Cờ thật của từng quốc gia trong hồ sơ và bảng xếp hạng.
• Nhà máy mới, lều tuyết mới và rác chi tiết hơn trên phong cảnh vùng cực.
• Ứng dụng nhanh và nhẹ hơn trên điện thoại cấu hình thấp.
</vi>
<zh-CN>
• FrostPom 现已支持 15 种语言，包括简体中文。
• 用邮箱创建账号时，我们会发送验证码来确认邮箱。
• 个人资料和排行榜中显示各国的国旗。
• 极地风景中有了新工厂、新冰屋和更精细的垃圾。
• 在配置较低的手机上运行得更快、更轻巧。
</zh-CN>
<zh-TW>
• FrostPom 現已支援 15 種語言，包括繁體中文。
• 用郵箱建立帳號時，我們會傳送驗證碼來確認郵箱。
• 個人檔案和排行榜中顯示各國的國旗。
• 極地風景中有了新工廠、新冰屋和更精細的垃圾。
• 在規格較低的手機上執行得更快、更輕巧。
</zh-TW>
```

## Novedades de la versión 5.1.0 (la anterior, como referencia)

Van en **Producción → Crear versión → Notas de la versión** (máximo 500 caracteres por idioma).

```text
<es-419>
• Íconos nuevos en toda la app, en lugar de emojis.
• Arreglamos la notificación de enfoque que aparecía sin ningún pomodoro en curso.
• Más fluida en celulares sencillos: modo liviano automático y nieve más eficiente.
• Ahorra batería: los widgets ya no despiertan el teléfono cada media hora.
• Los botones de tus audífonos ya no inician ni reanudan un pomodoro sin querer.
</es-419>
<en-US>
• New icons across the app instead of emojis.
• Fixed the focus notification that appeared with no pomodoro running.
• Smoother on budget phones: automatic lite mode and more efficient snow.
• Saves battery: widgets no longer wake your phone every half hour.
• Your headphone buttons no longer start or resume a pomodoro by accident.
</en-US>
```

Si tu ficha usa otros idiomas (por ejemplo `es-ES` en vez de `es-419`), cambia la etiqueta por la que muestra Play Console.

## Novedades de la versión 5.0.0 (la de lanzamiento, como referencia)

Van en **Producción → Crear versión → Notas de la versión** (máximo 500 caracteres por idioma).

```text
<es-419>
¡FrostPom ya está disponible para todos!
• Temporizador pomodoro con rangos, misiones, logros y tu mascota polar.
• Ranking global con un límite saludable de 4 horas al día.
• Tu progreso en el celular y en el computador.
• Entra con tu correo, Google, Microsoft o Discord.
• Premium mensual, anual o de por vida.
Gracias a todos los que probaron la app y nos ayudaron a mejorarla.
</es-419>
<en-US>
FrostPom is now available for everyone!
• Pomodoro timer with ranks, missions, achievements and your polar pet.
• Global leaderboard with a healthy 4-hour daily limit.
• Your progress on your phone and your computer.
• Sign in with email, Google, Microsoft or Discord.
• Monthly, yearly or lifetime Premium.
Thanks to everyone who tested the app and helped us improve it.
</en-US>
```

Si tu ficha usa otros idiomas (por ejemplo `es-ES` en vez de `es-419`), cambia la etiqueta por la que muestra Play Console.

---

## 3. Pasos para publicar

1. **Claves.** Vuelve a pegar en `js/config.js` tu `captcha.siteKey` (0x…) y tu `premium.play.revenueCatKey` (goog_…). El zip sale con las dos vacías, como siempre.
2. **app-ads.txt.** Abre `https://sebasurregor.github.io/app-ads.txt` en el navegador: debe mostrar tu línea de AdMob (`docs/ANUNCIOS.md`, 5.1, punto 6). Sin ese archivo, AdMob muestra menos anuncios.
3. **GitHub.** `git push` (la web y la política de privacidad).
4. **Android.** `npm run android:actualizar`. La línea **[OK]** debe decir `Versión de la app: 5.0.0 (versionCode 50000)` y `AdMob: tu ID de app`. Genera el `.aab` firmado.
5. **Play Console (antes de enviar):**
   - Contenido de la app → **Anuncios**: "Sí, contiene anuncios".
   - **ID de publicidad**: "Sí", para "Publicidad o marketing".
   - **Seguridad de los datos**: lo de AdMob (`docs/google-play/FICHA.md`) y, en **Nombre**, el propósito "Administración de la cuenta".
   - (v5.0.0, revisión legal) **Detalles de la cuenta de desarrollador**: correo, teléfono y sitio web; y el **estado de comerciante** de la Unión Europea (vendes Premium y gemas: eres comerciante). Detalle en `docs/LANZAMIENTO-LEGAL.md`, punto 17.
   - **Nombre de la ficha:** se mantiene "FrostPom: Pomodoro Timer" (decisión del autor; riesgo en `docs/LANZAMIENTO-LEGAL.md`, punto 20).
   - En **AdMob → Privacidad y mensajería**, que estén publicados los mensajes de GDPR (Europa) y de estados de EE. UU. (punto 4).
6. **Cuando aprueben el acceso:** Producción → **Crear versión** → sube el `.aab` 5.0.0, pega las novedades de la sección 2 y envíala a revisión. Puedes publicar para el 100 % o empezar con un porcentaje (por ejemplo 20 %) y subirlo después.
7. **AdMob:** cuando la app ya esté en Play, en AdMob → Apps → FrostPom → **Vincular a una tienda de apps**. Los primeros días puede haber pocos anuncios mientras AdMob revisa la app.

**Nunca toques tus propios anuncios reales**: AdMob puede suspender la cuenta. Para probar, pon `testing: true`, compila en tu celular y vuelve a `false` antes del `.aab` de producción.

---

## Fuentes

- Google Play, requisitos de prueba para cuentas personales nuevas: https://support.google.com/googleplay/android-developer/answer/14151465
- AdMob, app-ads.txt: https://support.google.com/admob/answer/9363762
- AdMob, vincular la app a una tienda: https://support.google.com/admob/answer/3034835
