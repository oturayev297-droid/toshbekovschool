import { PageHeader } from "@/components/layout/page-header";
import {
  DormPanel,
  SubjectsPanel,
  TelegramPanel,
  UsersPanel,
} from "@/components/settings/settings-panels";
import { t } from "@/i18n";
import { Button } from "@/components/ui/button";
import { MessageLog } from "@/components/settings/message-log";
import { MessageTemplates } from "@/components/messages/message-templates";
import { HashTabs } from "@/components/ui/hash-tabs";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const metadata = { title: "Sozlamalar" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Sozlamalar"
        description="Yo'nalishlar va narxlar, yotoqxona, Telegram, xabar shablonlari, foydalanuvchilar va rollar"
        actions={<Button>O&apos;zgarishlarni saqlash</Button>}
      />
      <HashTabs defaultValue="fanlar">
        <TabsList aria-label="Sozlamalar bo'limlari">
          <TabsTrigger value="fanlar">Yo&apos;nalishlar va narxlar</TabsTrigger>
          <TabsTrigger value="yotoqxona">{t.settings.dormTab}</TabsTrigger>
          <TabsTrigger value="telegram">Telegram</TabsTrigger>
          <TabsTrigger value="shablonlar">{t.templates.tab}</TabsTrigger>
          <TabsTrigger value="foydalanuvchilar">Foydalanuvchilar va rollar</TabsTrigger>
        </TabsList>
        <TabsContent value="fanlar">
          <SubjectsPanel />
        </TabsContent>
        <TabsContent value="yotoqxona">
          <DormPanel />
        </TabsContent>
        <TabsContent value="telegram">
          <div className="space-y-6">
            <TelegramPanel />
            <MessageLog />
          </div>
        </TabsContent>
        <TabsContent value="shablonlar">
          <MessageTemplates />
        </TabsContent>
        <TabsContent value="foydalanuvchilar">
          <UsersPanel />
        </TabsContent>
      </HashTabs>
    </>
  );
}
