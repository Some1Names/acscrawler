# เอกสารอ้างอิง ACS Crawlers

เปเปอร์ชุดนี้ใช้ประกอบคำอธิบาย OOP การสร้างแผนที่ และการทดสอบสมดุลของ ACS Crawlers ส่วน Vampire Crawlers เป็นเกมอ้างอิงด้านการออกแบบ ฟังก์ชันในโค้ดและผลการทดสอบของ ACS Crawlers เป็นหลักฐานของโปรเจกต์เอง

## เปเปอร์ที่แนบในโฟลเดอร์ papers

### 1. การซ่อนรายละเอียดภายในโมดูล

Parnas, D. L. (1972). *On the criteria to be used in decomposing systems into modules*. Communications of the ACM, 15(12), 1053–1058. [DOI](https://doi.org/10.1145/361598.361623) · [ไฟล์ PDF](papers/01_Parnas_1972_Information_Hiding.pdf)

**ใช้ในรูปเล่ม** อธิบายแนวคิด information hiding ซึ่งเห็นได้ใน `Deck` ของเกม โค้ดเรียกอ่านหรือเล่นไพ่ผ่านเมธอดของสำรับ และ `Deck` ดูแลวิธีเก็บไพ่ในแต่ละกองเอง

**จุดที่ควรอ่าน** เปรียบเทียบวิธีแบ่งระบบสองแบบและเหตุผลในการซ่อนการตัดสินใจภายในโมดูล ช่วงหน้า 1056–1058 ของวารสาร สำเนานี้คงข้อความให้สิทธิ์พิมพ์ซ้ำโดย Association for Computing Machinery ไว้ครบ

### 2. สร้างผังดันเจียนก่อนวางสิ่งของ

Cerny Green, M., Khalifa, A., Alsoughayer, A., Surana, D., Liapis, A., & Togelius, J. (2019). *Two-step constructive approaches for dungeon generation*. Proceedings of the FDG Workshop on Procedural Content Generation. [คลัง University of Malta](https://www.um.edu.mt/library/oar/handle/123456789/47533) · [ไฟล์ PDF](papers/02_CernyGreen_et_al_2019_Dungeon_Generation.pdf)

**ใช้ในรูปเล่ม** งานนี้ศึกษาการแยกสร้างผังกับการวางวัตถุในด่าน เทียบได้กับ ACS Crawlers ที่เรียก `MapGenerator.carve()` เพื่อสร้างผัง แล้วใช้ระยะทางจากจุดเริ่มต้นเพื่อหาช่องที่เดินถึงก่อนวางศัตรู ล็อกเกอร์ และทางออก อัลกอริทึมในบทความเป็นของเกม MiniDungeons 2

**จุดที่ควรอ่าน** หัวข้อ 4 อธิบายขั้นตอนสร้างผังและวางวัตถุ สำเนาจากมหาวิทยาลัยคงข้อความอนุญาตให้ใช้ส่วนตัวหรือในชั้นเรียนไว้หน้าแรก

## เปเปอร์และแหล่งอ่านเพิ่มเติม

- **โครงสร้างและรูปแบบ OOP** — Gamma, E., Helm, R., Johnson, R., & Vlissides, J. (1993). *Design patterns: Abstraction and reuse of object-oriented design*. ECOOP ’93, LNCS 707, 406–431. ใช้เป็นแหล่งอธิบายแนวคิดการจัดโครงสร้างและใช้ซ้ำใน OOP [Springer](https://link.springer.com/chapter/10.1007/3-540-47910-4_21)
- **ภาพรวมการสร้างดันเจียน** — van der Linden, R., Lopes, R., & Bidarra, R. (2014). *Procedural generation of dungeons*. IEEE Transactions on Computational Intelligence and AI in Games, 6(1), 78–89. ใช้เขียนงานที่เกี่ยวข้องว่ามีวิธีสร้างดันเจียนแบบใดบ้าง [DOI](https://doi.org/10.1109/TCIAIG.2013.2290371) · [ฉบับผู้เขียนที่ TU Delft](https://graphics.tudelft.nl/Publications-new/2014/LLB14/Procedural.pdf)
- **ความสุ่มในเกมจัดสำรับ** — Andersson, J., Trojanowski, M., & Alvarez, A. (2023). *Are you lucky or skilled? An analysis of elements of randomness in Slay the Spire*. IEEE Conference on Games. ใช้ตั้งประเด็นอภิปรายเรื่องความสุ่มกับการเลือกการ์ด ผลการศึกษามาจาก Slay the Spire ส่วน ACS Crawlers ใช้ผลจากบอตเพื่อประเมินเกมของตัวเอง [DOI](https://doi.org/10.1109/CoG57401.2023.10333231) · [ฉบับผู้เขียน](https://aeau.github.io/assets/papers/2023/andersson2023-cog03.pdf)

## เกมอ้างอิง

- **poncle และ Nosebleed Interactive. (2026). Vampire Crawlers.** ใช้อ้างอิงแนวสำรวจดันเจียนแบบผลัดกันเล่นและคอมโบจากการเล่นการ์ดเรียงค่าพลังงาน [หน้าทางการบน Steam](https://store.steampowered.com/app/3265700/)
- **poncle และ Nosebleed Interactive. (2026). QOL improvements update, v1.5.** ใช้อ้างอิงฟีเจอร์ Deck View และ Grim Grimoire [ประกาศอัปเดตบน Steam](https://store.steampowered.com/news/app/3265700/view/559155780967728092)
