import { PageHeader } from "@/components/layout/page-header";
import { ClassesPanel, DormPanel, SubjectsPanel } from "@/components/settings/settings-api-panels";
import { TelegramPanel, UsersPanel } from "@/components/settings/settings-panels";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";

export const metadata = { title: "Sozlamalar" };

/**
 * Sozlamalar — 2-bosqichdan haqiqiy API: sinflar, fanlar va narxlar, yotoqxona (xonalar, smena).
 * Telegram va foydalanuvchilar ro'yxati hali maket (6- va 12-bosqichlar); ruxsatlar matritsasi haqiqiy.
 */
export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Sozlamalar"
        description="Sinflar, yo'nalishlar va narxlar, yotoqxona, Telegram, foydalanuvchilar va rollar"
      />
      <Tabs defaultValue="sinflar">
        <TabsList aria-label="Sozlamalar bo'limlari">
          <TabsTrigger value="sinflar">{t.settingsApi.classesTab}</TabsTrigger>
          <TabsTrigger value="fanlar">Yo&apos;nalishlar va narxlar</TabsTrigger>
          <TabsTrigger value="yotoqxona">{t.settings.dormTab}</TabsTrigger>
          <TabsTrigger value="telegram">
            Telegram <Badge>Maket</Badge>
          </TabsTrigger>
          <TabsTrigger value="foydalanuvchilar">Foydalanuvchilar va rollar</TabsTrigger>
        </TabsList>
        <TabsContent value="sinflar">
          <ClassesPanel />
        </TabsContent>
        <TabsContent value="fanlar">
          <SubjectsPanel />
        </TabsContent>
        <TabsContent value="yotoqxona">
          <DormPanel />
        </TabsContent>
        <TabsContent value="telegram">
          <p className="mb-4 text-sm text-muted-foreground">{t.settingsApi.mockTab}</p>
          <TelegramPanel />
        </TabsContent>
        <TabsContent value="foydalanuvchilar">
          <p className="mb-4 text-sm text-muted-foreground">{t.settingsApi.rolesSource}</p>
          <UsersPanel />
        </TabsContent>
      </Tabs>
    </>
  );
}
